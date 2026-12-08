package rdhxb.sudopservice.service;

import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.base.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.nip.NIPMessage;
import rdhxb.common.sudop.SudopData;
import rdhxb.sudopservice.client.SudopClient;
import rdhxb.sudopservice.dto.SudopApiResponse;
import rdhxb.sudopservice.entity.SudopModel;
import rdhxb.sudopservice.repository.SudopRepository;
import rdhxb.sudopservice.sudopMapper.SudopMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class SudopServiceTest {

    @Mock
    SudopClient client;

    @Mock
    SudopRepository repository;

    @Mock
    SudopMapper mapper;

    @InjectMocks
    SudopService service;


    @Test
    void shouldResponseWithStatusFailWhenNipIsNull(){
        // given
        UUID requestId = UUID.randomUUID();
        RepliesModel replie = new RepliesModel();
        replie.setRequestId(requestId);
        replie.setSource(Source.SUDOP);
        replie.setStatus(Status.PENDING);

        NIPMessage mess = new NIPMessage();
        mess.setRequestId(requestId);
        mess.setNIP(null);

        // when
        replie = service.receiveNipNumber(mess);

        // then
        assertThat(replie.getStatus()).isEqualTo(Status.FAILED);
        assertThat(replie.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT);
        assertThat(replie.getRequestId()).isEqualTo(requestId);

        verifyNoInteractions(client, repository, mapper);

    }

    @Test
    void shouldReturnNotFoundWhenNoResults() throws IOException, InterruptedException, PermanentApiException {
        //given
        UUID requestId = UUID.randomUUID();
        RepliesModel replie = new RepliesModel();
        replie.setRequestId(requestId);
        replie.setSource(Source.SUDOP);
        replie.setStatus(Status.PENDING);
        String nip = "1231231231";

        NIPMessage mess = new NIPMessage();
        mess.setRequestId(requestId);
        mess.setNIP(nip);

        when(client.getData(nip)).thenReturn(new SudopApiResponse(0,null));

        // when
        replie = service.receiveNipNumber(mess);

        // then
        assertThat(replie.getStatus()).isEqualTo(Status.NOT_FOUND);
        assertThat(replie.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND);
        assertThat(replie.getRequestId()).isEqualTo(requestId);
        verifyNoInteractions(mapper);

    }
    @Test
    void shouldSaveAllResultsAndReturnList() throws IOException, InterruptedException, PermanentApiException {
        //given
        UUID requestId = UUID.randomUUID();
        RepliesModel replie = new RepliesModel();
        replie.setRequestId(requestId);
        replie.setSource(Source.SUDOP);
        replie.setStatus(Status.PENDING);
        String nip = "1231231231";

        NIPMessage mess = new NIPMessage();
        mess.setRequestId(requestId);
        mess.setNIP(nip);

        SudopApiResponse.Wynik wynik1 = wynik("Urzad Miasta");
        SudopApiResponse.Wynik wynik2 = wynik("PARP");
        SudopModel model1 = new SudopModel();
        model1.setNazwaUdzielajacegoPomocy("Urzad Miasta");
        SudopModel model2 = new SudopModel();
        model2.setNazwaUdzielajacegoPomocy("PARP");
        SudopData data1 = sudopData("Urzad Miasta");
        SudopData data2 = sudopData("PARP");

        when(client.getData(nip)).thenReturn(new SudopApiResponse(2, List.of(wynik1, wynik2)));
        when(mapper.toSudopModel(wynik1)).thenReturn(model1);
        when(mapper.toSudopModel(wynik2)).thenReturn(model2);
        when(mapper.toSudopData(model1)).thenReturn(data1);
        when(mapper.toSudopData(model2)).thenReturn(data2);

        // when
        replie = service.receiveNipNumber(mess);

        // then
        ArgumentCaptor<List<SudopModel>> captor = ArgumentCaptor.forClass(List.class);
        verify(repository).saveAll(captor.capture());
        assertThat(captor.getValue()).hasSize(2);
        assertThat(captor.getValue()).allMatch(model -> requestId.equals(model.getRequestId()));

        assertThat(replie.getStatus()).isEqualTo(Status.SUCCESS);
        assertThat(replie.getPayload()).isEqualTo(List.of(data1, data2));
    }

    @Test void shouldReturnFailedWhenClientThrows() throws IOException, InterruptedException, PermanentApiException {
        //given
        UUID requestId = UUID.randomUUID();
        RepliesModel replie = new RepliesModel();
        replie.setRequestId(requestId);
        replie.setSource(Source.SUDOP);
        replie.setStatus(Status.PENDING);
        String nip = "1231231231";

        NIPMessage mess = new NIPMessage();
        mess.setRequestId(requestId);
        mess.setNIP(nip);

        when(client.getData(nip))
                .thenThrow(new PermanentApiException("Fail to catch data", ErrorCode.UNAVAILABLE));

        // when
        replie = service.receiveNipNumber(mess);

        // then
        assertThat(replie.getStatus()).isEqualTo(Status.FAILED);
        assertThat(replie.getPayload()).isNull();
        assertThat(replie.getErrorMessage()).contains("Fail to catch data");
        assertThat(replie.getErrorCode()).isEqualTo(ErrorCode.UNAVAILABLE);
        verifyNoInteractions(repository, mapper);
    }

    private SudopApiResponse.Wynik wynik(String nazwa) {
        return new SudopApiResponse.Wynik(LocalDate.of(2024, 5, 10), "1111111111", nazwa,
                null, null, null, null, null, null, new BigDecimal("1000"), null);
    }

    private SudopData sudopData(String nazwa) {
        return new SudopData(LocalDate.of(2024, 5, 10), "1111111111", nazwa,
                null, null, null, null, null, null, new BigDecimal("1000"), null);
    }
}
