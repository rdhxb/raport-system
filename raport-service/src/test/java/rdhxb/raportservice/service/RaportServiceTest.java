package rdhxb.raportservice.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import rdhxb.common.base.ErrorCode;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.finance.FinanceRabbit;
import rdhxb.common.krs.KRSNumberModel;
import rdhxb.common.krs.KrsData;
import rdhxb.common.nip.NIPMessage;
import rdhxb.common.summary.SummaryData;
import rdhxb.raportservice.config.RabbitMqConfig;
import rdhxb.raportservice.dto.RaportDto;
import rdhxb.raportservice.dto.RaportSourceDto;
import rdhxb.raportservice.entity.Raport;
import rdhxb.raportservice.entity.RaportSource;
import rdhxb.raportservice.model.GeneratedFrom;
import rdhxb.raportservice.model.RaportStatus;
import rdhxb.raportservice.model.SourceStatus;
import rdhxb.raportservice.repository.RaportRepository;
import rdhxb.raportservice.repository.RaportSourceRepository;
import tools.jackson.databind.ObjectMapper;


import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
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

    @Test
    void getReplies_krsSuccessWithNip_shouldSetNipAndSendNipMessageWhenNoWlSource(){

        // given
        UUID requestId = UUID.randomUUID();
        String nipNum = "1231231231";

        Raport raport = new Raport();
        raport.setRequestId(requestId);
        raport.setStatus(RaportStatus.IN_PROGRESS);

        RaportSource krsSource = new RaportSource();
        krsSource.setSource(Source.KRS);
        krsSource.setStatus(SourceStatus.PENDING);
        krsSource.setRaport(raport);

        RepliesModel replies = new RepliesModel();
        replies.setRequestId(requestId);
        replies.setSource(Source.KRS);
        replies.setStatus(Status.SUCCESS);
        replies.setPayload(new Object());


        KrsData krsData = mock(KrsData.class);
        when(krsData.nip()).thenReturn(nipNum);

        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.KRS)).thenReturn(Optional.of(krsSource));
        when(mapper.convertValue(any(), eq(KrsData.class))).thenReturn(krsData);
        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.WL)).thenReturn(Optional.empty());
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(true);

        // when
        raportService.getReplies(replies);

        // then
        // KRS source marked as SUCCESS
        assertEquals(SourceStatus.SUCCESS, krsSource.getStatus());
        assertNotNull(krsSource.getReceivedAt());

        // raport got NIP from KRS and is still in progress
        assertEquals(nipNum, raport.getNipNumber());
        assertEquals(RaportStatus.IN_PROGRESS, raport.getStatus());

        // 2 saves: updated KRS source and new WL source
        ArgumentCaptor<RaportSource> sourceCaptor = ArgumentCaptor.forClass(RaportSource.class);
        verify(raportSourceRepository, times(2)).save(sourceCaptor.capture());
        RaportSource wlSource = sourceCaptor.getAllValues().get(1);

        assertEquals(Source.WL, wlSource.getSource());
        assertEquals(SourceStatus.PENDING, wlSource.getStatus());
        assertEquals(raport, wlSource.getRaport());

        // 1 rabbit message to nip exchange with nip.krs routing key
        ArgumentCaptor<NIPMessage> nipCaptor = ArgumentCaptor.forClass(NIPMessage.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.NIP_EXCHANGER), eq("nip.krs"), nipCaptor.capture());
        NIPMessage nipMessage = nipCaptor.getValue();

        assertEquals(nipNum, nipMessage.getNIP());
        assertEquals(requestId, nipMessage.getRequestId());

        verifyNoMoreInteractions(rabbitTemplate);
    }

    @Test
    void getReplies_krsSuccessWithNip_shouldNotSendNipMessageWhenWlSourceExists(){

        // given
        UUID requestId = UUID.randomUUID();
        String nipNum = "1231231231";

        Raport raport = new Raport();
        raport.setRequestId(requestId);
        raport.setStatus(RaportStatus.IN_PROGRESS);

        RaportSource krsSource = new RaportSource();
        krsSource.setSource(Source.KRS);
        krsSource.setStatus(SourceStatus.PENDING);
        krsSource.setRaport(raport);

        // WL source already exists
        RaportSource wlSource = new RaportSource();
        wlSource.setSource(Source.WL);
        wlSource.setStatus(SourceStatus.PENDING);
        wlSource.setRaport(raport);

        RepliesModel replies = new RepliesModel();
        replies.setRequestId(requestId);
        replies.setSource(Source.KRS);
        replies.setStatus(Status.SUCCESS);
        replies.setPayload(new Object());

        KrsData krsData = mock(KrsData.class);
        when(krsData.nip()).thenReturn(nipNum);

        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.KRS)).thenReturn(Optional.of(krsSource));
        when(mapper.convertValue(any(), eq(KrsData.class))).thenReturn(krsData);
        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.WL)).thenReturn(Optional.of(wlSource));
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(true);

        // when
        raportService.getReplies(replies);

        // then
        // KRS source marked as SUCCESS
        assertEquals(SourceStatus.SUCCESS, krsSource.getStatus());
        assertNotNull(krsSource.getReceivedAt());

        // raport still gets NIP even if WL already exists
        assertEquals(nipNum, raport.getNipNumber());
        assertEquals(RaportStatus.IN_PROGRESS, raport.getStatus());

        // only 1 save (KRS source), no new WL source created
        verify(raportSourceRepository, times(1)).save(any(RaportSource.class));

        // no NIP message sent
        verifyNoInteractions(rabbitTemplate);
    }

    @ParameterizedTest
    @CsvSource({
            "SUCCESS, SUCCESS",
            "NOT_FOUND, SKIPPED",
            "FAILED, FAILED"
    })
    void getReplies_shouldMapReplyStatusToSourceStatus(Status replieStatus, SourceStatus expectedStatus){

        // given
        UUID requestId = UUID.randomUUID();
        Raport raport = new Raport();
        RaportSource raportSource = new RaportSource();
        raportSource.setStatus(SourceStatus.PENDING);
        raportSource.setSource(Source.CRBR);
        raportSource.setRaport(raport);

        RepliesModel replies = new RepliesModel();
        replies.setStatus(replieStatus);
        replies.setRequestId(requestId);
        replies.setSource(Source.CRBR);
        replies.setErrorMessage("Error message !");
        replies.setErrorCode(ErrorCode.UNAVAILABLE);

        // stubs
        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.CRBR)).thenReturn(Optional.of(raportSource));
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(true);

        // when
        raportService.getReplies(replies);

        // then

        assertEquals(expectedStatus, raportSource.getStatus());
        assertNotNull(raportSource.getReceivedAt());
        assertEquals(replies.getErrorMessage(), raportSource.getErrorMessage());
        assertEquals(ErrorCode.UNAVAILABLE, raportSource.getErrorCode());
        verify(raportSourceRepository).save(raportSource);

    }

    @Test
    void getReplies_shouldDoNothingWhenRepliesIsNull(){
        // given
        RepliesModel replies = null;

        // when
        raportService.getReplies(replies);

        // then
        verifyNoInteractions(raportSourceRepository, raportRepository, rabbitTemplate, mapper);
    }

    @Test
    void getReplies_shouldDoNothingWhenSourceIsNull(){
        // given
        RepliesModel replies = new RepliesModel();
        replies.setRequestId(UUID.randomUUID());
        replies.setStatus(Status.SUCCESS);
        replies.setSource(null);

        // when
        raportService.getReplies(replies);

        // then
        verifyNoInteractions(raportSourceRepository, raportRepository, rabbitTemplate, mapper);
    }

    @Test
    void markDoneIfComplete_shouldNotMarkDoneWhenAnySourceIsPending(){
        // given
        UUID requestId = UUID.randomUUID();
        Raport raport = new Raport();
        raport.setStatus(RaportStatus.IN_PROGRESS);
        raport.setRequestId(requestId);
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(true);

        // when
        raportService.markDoneIfComplete(raport.getRequestId());

        // then
        verifyNoInteractions(raportRepository);
    }

    @Test
    void markDoneIfComplete_shouldMarkDoneAndSetCompletedAtWhenNoSourceIsPending(){
        // given
        Raport raport = new Raport();
        UUID requestId = UUID.randomUUID();
        raport.setRequestId(requestId);
        raport.setStatus(RaportStatus.IN_PROGRESS);
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(raport.getRequestId(), SourceStatus.PENDING, Source.SUDOP)).thenReturn(false);
        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));

        // when
        raportService.markDoneIfComplete(raport.getRequestId());

        // then
        assertNotNull(raport.getCompletedAt());
        assertEquals(RaportStatus.DONE, raport.getStatus());
    }

    @Test
    void markDoneIfComplete_shouldKeepCompletedAtWhenRaportAlreadyDone(){
        // given
        Instant completedAt = Instant.parse("2026-01-01T10:00:00Z");
        Raport raport = new Raport();
        UUID requestId = UUID.randomUUID();
        raport.setCompletedAt(completedAt);
        raport.setRequestId(requestId);
        raport.setStatus(RaportStatus.DONE);
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(false);
        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));

        // when
        raportService.markDoneIfComplete(raport.getRequestId());

        // then
        assertEquals(completedAt, raport.getCompletedAt());
        assertEquals(RaportStatus.DONE, raport.getStatus());
    }


    @ParameterizedTest
    @EnumSource(value = Status.class, names = {"SUCCESS", "NOT_FOUND", "FAILED"})
    void getReplies_sudopReply_shouldNotMarkRaportDoneWhenOtherSourcesPending(Status replyStatus){
        // given
        UUID requestId = UUID.randomUUID();
        Raport raport = new Raport();
        raport.setRequestId(requestId);

        RaportSource raportSource = new RaportSource();
        raportSource.setSource(Source.SUDOP);
        raportSource.setStatus(SourceStatus.PENDING);
        raportSource.setRaport(raport);

        RepliesModel replies = new RepliesModel();
        replies.setRequestId(raport.getRequestId());
        replies.setSource(Source.SUDOP);
        replies.setStatus(replyStatus);

        when(raportSourceRepository.findByRaportRequestIdAndSource(raport.getRequestId(), Source.SUDOP)).thenReturn(Optional.of(raportSource));
        // other (main) sources are still pending
        when(raportSourceRepository.existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP)).thenReturn(true);


        // when
        raportService.getReplies(replies);

        // then
        assertNotNull(raportSource.getReceivedAt());
        verify(raportSourceRepository).save(raportSource);

        // SUDOP reply checks pending sources too, but SUDOP itself is excluded from the check
        verify(raportSourceRepository).existsByRaportRequestIdAndStatusAndSourceIsNot(requestId, SourceStatus.PENDING, Source.SUDOP);
        verifyNoInteractions(raportRepository);
    }

    @Test
    void requestSudop_shouldThrowNotFoundWhenRaportDoesNotExist(){
        // given
        UUID requestId = UUID.randomUUID();
        when(raportRepository.findById(requestId)).thenReturn(Optional.empty());

        // when / then
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class, () -> raportService.requestSudop(requestId)
        );
        assertEquals(HttpStatus.NOT_FOUND, exception.getStatusCode());
        verifyNoInteractions(raportSourceRepository, rabbitTemplate);
    }

    @Test
    void requestSudop_shouldThrowConflictWhenRaportHasNoNip(){
        Raport raport = new Raport();
        UUID requestId = UUID.randomUUID();
        raport.setRequestId(requestId);
        when(raportRepository.findById(raport.getRequestId())).thenReturn(Optional.of(raport));

        // when / then
        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class, () -> raportService.requestSudop(requestId)
        );
        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        verifyNoInteractions(raportSourceRepository, rabbitTemplate);
    }

    @Test
    void requestSudop_shouldCreatePendingSourceAndSendMessageWhenNoSudopSource(){
        // given
        Raport raport = new Raport();
        String nipNum = "1231231231";
        UUID requestId = UUID.randomUUID();
        raport.setRequestId(requestId);
        raport.setNipNumber(nipNum);

        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findByRaportRequestIdAndSource(raport.getRequestId(), Source.SUDOP)).thenReturn(Optional.empty());

        // when
        UUID result = raportService.requestSudop(requestId);

        // then
        assertEquals(requestId, result);
        ArgumentCaptor<RaportSource> sourceCaptor = ArgumentCaptor.forClass(RaportSource.class);
        verify(raportSourceRepository).save(sourceCaptor.capture());
        assertEquals(Source.SUDOP , sourceCaptor.getValue().getSource());
        assertEquals(SourceStatus.PENDING, sourceCaptor.getValue().getStatus());

        ArgumentCaptor<NIPMessage> messCaptor = ArgumentCaptor.forClass(NIPMessage.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.SUDOP_EXCHANGER), eq(""), messCaptor.capture());
        assertEquals(requestId, messCaptor.getValue().getRequestId());
        assertEquals(nipNum, messCaptor.getValue().getNIP());

        verifyNoMoreInteractions(rabbitTemplate);


    }

    @Test
    void requestSudop_shouldResetFailedSourceAndResendMessage(){
        // given
        UUID requestId = UUID.randomUUID();
        String nipNum = "1231231231";

        Raport raport = new Raport();
        raport.setRequestId(requestId);
        raport.setNipNumber(nipNum);

        // old data from the failed attempt, must be cleared on retry
        RaportSource failedSource = new RaportSource();
        failedSource.setSource(Source.SUDOP);
        failedSource.setStatus(SourceStatus.FAILED);
        failedSource.setRaport(raport);
        failedSource.setErrorMessage("Timeout");
        failedSource.setErrorCode(ErrorCode.TIMEOUT);
        failedSource.setPayload("{}");
        failedSource.setReceivedAt(Instant.parse("2026-01-01T10:00:00Z"));

        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.SUDOP)).thenReturn(Optional.of(failedSource));

        // when
        UUID result = raportService.requestSudop(requestId);

        // then
        assertEquals(requestId, result);

        assertEquals(SourceStatus.PENDING, failedSource.getStatus());
        assertNull(failedSource.getErrorMessage());
        assertNull(failedSource.getErrorCode());
        assertNull(failedSource.getPayload());
        assertNull(failedSource.getReceivedAt());

        verify(raportSourceRepository).save(failedSource);

        ArgumentCaptor<NIPMessage> messCaptor = ArgumentCaptor.forClass(NIPMessage.class);
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.SUDOP_EXCHANGER), eq(""), messCaptor.capture());
        assertEquals(requestId, messCaptor.getValue().getRequestId());
        assertEquals(nipNum, messCaptor.getValue().getNIP());

        verifyNoMoreInteractions(rabbitTemplate);
    }

    @Test
    void sendToSummary_shouldResetFailedAiSourceAndResendSummaryData(){
        // given
        UUID requestId = UUID.randomUUID();

        Raport raport = new Raport();
        raport.setRequestId(requestId);

        // old data from the failed attempt, must be cleared on retry
        RaportSource failedSource = new RaportSource();
        failedSource.setSource(Source.AI);
        failedSource.setStatus(SourceStatus.FAILED);
        failedSource.setRaport(raport);
        failedSource.setErrorMessage("Timeout");
        failedSource.setErrorCode(ErrorCode.TIMEOUT);
        failedSource.setPayload("{}");
        failedSource.setReceivedAt(Instant.parse("2026-01-01T10:00:00Z"));

        SummaryData summaryData = new SummaryData();

        // findById is called twice (sendToSummary and getRaport), one stub covers both
        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.AI)).thenReturn(Optional.of(failedSource));
        when(raportSourceToSummaryDataService.processRaport(any(), any())).thenReturn(summaryData);

        // when
        UUID result = raportService.sendToSummary(requestId);

        // then
        assertEquals(requestId, result);

        // failed source reset to PENDING with old data cleared
        assertEquals(SourceStatus.PENDING, failedSource.getStatus());
        assertNull(failedSource.getErrorMessage());
        assertNull(failedSource.getErrorCode());
        assertNull(failedSource.getPayload());
        assertNull(failedSource.getReceivedAt());

        // the same source is saved, not a new one (unique raport_id + source)
        verify(raportSourceRepository).save(failedSource);

        // exactly the summary data built by summary service is sent
        verify(rabbitTemplate).convertAndSend(eq(RabbitMqConfig.SUMMARY_EXCHANGE), eq("summKey"), same(summaryData));
        verifyNoMoreInteractions(rabbitTemplate);
    }

    @Test
    void getRaport_shouldThrowNotFoundWhenRaportDoesNotExist(){
        // given
        UUID id = UUID.randomUUID();
        when(raportRepository.findById(id)).thenReturn(Optional.empty());

        // when

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> raportService.getRaport(id),
                "should throw when raport missing"
        );

        // then
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
        verify(raportSourceRepository, never()).findAllByRaport(any());
    }

    @Test
    void getRaport_shouldMapRaportAndSourcesToDto(){
        // given
        UUID requestId = UUID.randomUUID();
        String krsNum = "1231231231";
        String nipNum = "1122334455";
        Raport raport = new Raport();
        raport.setRequestId(requestId);
        raport.setKrsNumber(krsNum);
        raport.setNipNumber(nipNum);
        raport.setStatus(RaportStatus.DONE);
        raport.setGeneratedFrom(GeneratedFrom.KRS);
        Instant completedAt = Instant.now();
        raport.setCompletedAt(completedAt);

        List<RaportSourceDto> sourcesDto = List.of(
                new RaportSourceDto(Source.KRS, SourceStatus.SUCCESS, null, "{}",null)
        );

        when(raportRepository.findById(requestId)).thenReturn(Optional.of(raport));
        when(raportSourceRepository.findAllByRaport(raport)).thenReturn(sourcesDto);

        // when
        RaportDto raportDto = raportService.getRaport(requestId);

        // then
        assertEquals(requestId, raportDto.requestId());
        assertEquals(RaportStatus.DONE, raportDto.status());
        assertEquals(completedAt, raportDto.completedAt());
        assertEquals(GeneratedFrom.KRS, raportDto.generatedFrom());
        assertEquals(krsNum, raportDto.krsNumber());
        assertEquals(nipNum, raportDto.nipNumber());
        assertSame(sourcesDto, raportDto.raportSources());

        verify(raportSourceRepository).findAllByRaport(raport);
    }
}
