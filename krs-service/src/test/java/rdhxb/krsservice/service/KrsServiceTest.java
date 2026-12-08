package rdhxb.krsservice.service;

import rdhxb.common.base.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Status;
import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.exception.TransientApiException;
import rdhxb.common.krs.KRSNumberModel;
import rdhxb.krsservice.client.KrsClient;
import rdhxb.krsservice.dto.KrsApiResponse;
import rdhxb.krsservice.krsMapper.KrsMapper;
import rdhxb.krsservice.entity.KrsModel;
import rdhxb.krsservice.repository.KrsRepository;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class KrsServiceTest {

    // Atrapy (mocki) - zamiast prawdziwego API, bazy i mappera
    @Mock
    KrsClient krsClient;
    @Mock
    KrsRepository krsRepository;
    @Mock
    KrsMapper mapper;

    @InjectMocks
    KrsService krsService;

    @Test
    void shouldSaveNewModelWhenNotInDb() {
        UUID requestId = UUID.fromString("ae9c9327-3793-4f0c-9834-d5209e2b1841");
        KRSNumberModel message = new KRSNumberModel(requestId, "0000028860");

        KrsModel modelFromApi = new KrsModel();
        modelFromApi.setKrsNumber("0000028860");
        modelFromApi.setDataOstatniegoWpisu(LocalDate.of(2026, 7, 21));


        when(mapper.toKrsModel(any(), any())).thenReturn(modelFromApi);

        when(krsRepository.findKrsModelByKrsNumber("0000028860")).thenReturn(null);

        RepliesModel result = krsService.receiveKrsNumber(message);


        verify(krsRepository).save(modelFromApi);

        assertEquals(Status.SUCCESS, result.getStatus());
        assertEquals(requestId, result.getRequestId());
    }

    @Test
    public void shouldUpdateOnlyFatchedAt(){
        UUID requestId = UUID.fromString("ae9c9327-3793-4f0c-9834-d5209e2b1841");
        KRSNumberModel message = new KRSNumberModel(requestId, "1234567890");

        KrsModel krsModel= new KrsModel();
        krsModel.setKrsNumber("1234567890");
        krsModel.setFetchedAt(Instant.parse("2026-10-01T10:00:00Z"));
        krsModel.setDataOstatniegoWpisu(LocalDate.parse("2027-02-01"));

        var dataInDb = new KrsModel();
        dataInDb.setKrsNumber("1234567890");
        dataInDb.setFetchedAt(Instant.parse("2026-09-01T10:00:00Z"));
        dataInDb.setDataOstatniegoWpisu(LocalDate.parse("2027-02-01"));
        dataInDb.setId(UUID.randomUUID());

        when(krsRepository.findKrsModelByKrsNumber("1234567890")).thenReturn(dataInDb);

        when(mapper.toKrsModel(any(), any())).thenReturn(krsModel);

        krsService.receiveKrsNumber(message);

        verify(krsRepository).save(dataInDb);


        assertEquals(dataInDb.getFetchedAt(), krsModel.getFetchedAt());

    }

    @Test
    public void updateDataWhenDifferenDataOstatinegoWpisu(){

        UUID requestId = UUID.randomUUID();
        KRSNumberModel requestMess = new KRSNumberModel(requestId, "1231231231");

        KrsModel krs = new KrsModel();
        krs.setDataOstatniegoWpisu(LocalDate.parse("2026-03-15"));
        krs.setKrsNumber("1231231231");

        var dataInDb = new KrsModel();
        dataInDb.setKrsNumber("1231231231");
        dataInDb.setDataOstatniegoWpisu(LocalDate.parse("2026-03-11"));
        dataInDb.setId(UUID.randomUUID());

        when(mapper.toKrsModel(any(), any())).thenReturn(krs);

        when(krsRepository.findKrsModelByKrsNumber("1231231231")).thenReturn(dataInDb);

        RepliesModel result = krsService.receiveKrsNumber(requestMess);

        verify(krsRepository).save(krs);

        assertEquals(dataInDb.getId(), krs.getId());
        assertEquals(Status.SUCCESS, result.getStatus());
        assertEquals(requestId, result.getRequestId());

    }

    @Test
    void shouldReturnNotFoundWhenKrsNotInRegister() throws PermanentApiException, IOException, InterruptedException {
        // given
        String krs = "1231231231";
        when(krsClient.getData(krs)).thenThrow(
                new PermanentApiException("KRS 1231231231 not found", ErrorCode.NOT_FOUND)
        );
        UUID requestId = UUID.randomUUID();
        KRSNumberModel krsNumberModel = new KRSNumberModel(requestId, krs);

        // when
        RepliesModel result = krsService.receiveKrsNumber(krsNumberModel);

        // then
        assertEquals(Status.NOT_FOUND, result.getStatus());
        assertEquals("KRS 1231231231 not found", result.getErrorMessage());
        assertEquals(ErrorCode.NOT_FOUND, result.getErrorCode());
        assertNull(result.getPayload());
        assertEquals(requestId, result.getRequestId());
        verify(krsRepository, never()).save(any());
    }

    @Test
    void shouldReturnFailedWhenClientThrowsOtherPermanentException() throws PermanentApiException, IOException, InterruptedException {
        // given
        String krs = "1231231231";
        when(krsClient.getData(krs)).thenThrow(
                new PermanentApiException("Wrong json from KRS API", ErrorCode.BAD_RESPONSE)
        );
        UUID requestId = UUID.randomUUID();
        KRSNumberModel krsNumberModel = new KRSNumberModel(requestId, krs);

        // when
        RepliesModel result = krsService.receiveKrsNumber(krsNumberModel);

        // then
        assertEquals(Status.FAILED, result.getStatus());
        assertEquals("Wrong json from KRS API", result.getErrorMessage());
        assertEquals(ErrorCode.BAD_RESPONSE, result.getErrorCode());
        assertNull(result.getPayload());
        assertEquals(requestId, result.getRequestId());
        verify(krsRepository, never()).save(any());
    }

    @Test
    void shouldThrowTransientWhenClientThrowsIOException() throws PermanentApiException, IOException, InterruptedException {
        // given
        String krs = "1231231231";
        when(krsClient.getData(krs)).thenThrow(
                new IOException("timeout")
        );
        UUID requestId = UUID.randomUUID();
        KRSNumberModel krsNumberModel = new KRSNumberModel(requestId, krs);

        // when
        TransientApiException tx = assertThrows(
                TransientApiException.class,
                () -> krsService.receiveKrsNumber(krsNumberModel)
        );

        // then
        assertTrue(tx.getMessage().contains("timeout"));
        // plain IOException (not HttpTimeoutException) = API unreachable
        assertEquals(ErrorCode.UNAVAILABLE, tx.getErrorCode());
        verify(krsRepository, never()).save(any());
    }


}
