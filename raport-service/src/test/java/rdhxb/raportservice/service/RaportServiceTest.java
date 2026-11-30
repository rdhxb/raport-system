package rdhxb.raportservice.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import rdhxb.common.base.Source;
import rdhxb.common.finance.FinanceRabbit;
import rdhxb.common.krs.KRSNumberModel;
import rdhxb.common.nip.NIPMessage;
import rdhxb.raportservice.config.RabbitMqConfig;
import rdhxb.raportservice.entity.Raport;
import rdhxb.raportservice.entity.RaportSource;
import rdhxb.raportservice.model.GeneratedFrom;
import rdhxb.raportservice.model.RaportStatus;
import rdhxb.raportservice.model.SourceStatus;
import rdhxb.raportservice.repository.RaportRepository;
import rdhxb.raportservice.repository.RaportSourceRepository;
import tools.jackson.databind.ObjectMapper;


import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class RaportServiceTest {

    @Mock
    RaportRepository raportRepository;
    @Mock
    RaportSourceRepository raportSourceRepository;
    @Mock
    RabbitTemplate rabbitTemplate;
    @Mock
    ObjectMapper mapper;
    @Mock
    RaportSourceToSummaryDataService raportSourceToSummaryDataService;

    @InjectMocks
    RaportService raportService;

    @Test
    void sendKrsToExchanger_shouldCreateRaportWithThreePendingSourcesAndSendTwoMessages(){

        // given
        String krsNum = "1231231231";
        when(raportRepository.save(any(Raport.class))).thenAnswer(invocation -> invocation.getArgument(0));


        // when
        UUID result = raportService.sendKrsToExchanger(krsNum);

        // then

        // Raport saved correctly
        ArgumentCaptor<Raport> raportCaptor = ArgumentCaptor.forClass(Raport.class);
        verify(raportRepository).save(raportCaptor.capture());
        Raport saved = raportCaptor.getValue();

        assertEquals(RaportStatus.IN_PROGRESS, saved.getStatus());
        assertEquals(GeneratedFrom.KRS, saved.getGeneratedFrom());
        assertEquals(krsNum, saved.getKrsNumber());
        assertNull(saved.getNipNumber());
        assertEquals(result, saved.getRequestId());

        // three pending raportSources
        ArgumentCaptor<RaportSource> sourceCaptor = ArgumentCaptor.forClass(RaportSource.class);
        verify(raportSourceRepository, times(3)).save(sourceCaptor.capture());
        List<RaportSource> sources = sourceCaptor.getAllValues();

        assertEquals(Source.KRS, sources.getFirst().getSource());
        assertEquals(Source.CRBR, sources.get(1).getSource());
        assertEquals(Source.FINANCE, sources.getLast().getSource());

        assertEquals(SourceStatus.PENDING , sources.getFirst().getStatus());
        assertEquals(SourceStatus.PENDING , sources.get(1).getStatus());
        assertEquals(SourceStatus.PENDING , sources.getLast().getStatus());


        // 2 rabbit messages to request exchanger and finance exchanger
        ArgumentCaptor<KRSNumberModel> requestCaptor = ArgumentCaptor.forClass(KRSNumberModel.class);
        ArgumentCaptor<KRSNumberModel> financeCaptor = ArgumentCaptor.forClass(KRSNumberModel.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.REQUESTS_EXCHANGE), eq(""), requestCaptor.capture());
        verify(rabbitTemplate).convertAndSend(eq(FinanceRabbit.EXCHANGE), eq(FinanceRabbit.ROUTING_KEY), financeCaptor.capture());

        KRSNumberModel krsMess = requestCaptor.getValue();
        KRSNumberModel krsMessFromFinance = financeCaptor.getValue();

        assertEquals(krsMess, krsMessFromFinance);
        assertEquals(krsNum, krsMess.getKrsNum());
        assertEquals(saved.getRequestId(), krsMess.getId());
        verifyNoMoreInteractions(rabbitTemplate);

    }

    @Test
    void sendNipToExchangerDirectly_shouldCreateRaportWithTwoPendingSourcesAndSendNipMessage(){

        // given
        String nipNum = "1231231231";
        when(raportRepository.save(any(Raport.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // when
        UUID result = raportService.sendNipToExchangerDirectly(nipNum);

        // then
        // Raport saved correctly
        ArgumentCaptor<Raport> raportCaptor = ArgumentCaptor.forClass(Raport.class);
        verify(raportRepository).save(raportCaptor.capture());
        Raport saved = raportCaptor.getValue();

        assertEquals(RaportStatus.IN_PROGRESS, saved.getStatus());
        assertEquals(GeneratedFrom.NIP, saved.getGeneratedFrom());
        assertEquals(nipNum, saved.getNipNumber());
        assertNull(saved.getKrsNumber());
        assertEquals(result, saved.getRequestId());

        // RaportSources two created with status pending CEIDG, WL
        ArgumentCaptor<RaportSource> sourceCaptor = ArgumentCaptor.forClass(RaportSource.class);
        verify(raportSourceRepository, times(2)).save(sourceCaptor.capture());
        List<RaportSource> sources = sourceCaptor.getAllValues();

        assertEquals(Source.CEIDG, sources.getFirst().getSource());
        assertEquals(Source.WL, sources.getLast().getSource());
        assertEquals(SourceStatus.PENDING, sources.getFirst().getStatus());
        assertEquals(SourceStatus.PENDING, sources.getLast().getStatus());

        // one rabbit message to nipExchanger with nipMessage
        ArgumentCaptor<NIPMessage> nipCaptor = ArgumentCaptor.forClass(NIPMessage.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.NIP_EXCHANGER), eq("nip.direct"), nipCaptor.capture());
        NIPMessage nipMessage = nipCaptor.getValue();

        assertEquals(nipNum, nipMessage.getNIP());
        assertEquals(saved.getRequestId(), nipMessage.getRequestId());

        verifyNoMoreInteractions(rabbitTemplate);

    }
}
