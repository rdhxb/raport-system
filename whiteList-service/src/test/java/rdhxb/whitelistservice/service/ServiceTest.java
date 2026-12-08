package rdhxb.whitelistservice.service;

import rdhxb.common.base.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.exception.TransientApiException;
import rdhxb.common.nip.NIPMessage;
import rdhxb.whitelistservice.client.WlClient;
import rdhxb.whitelistservice.entity.WlModel;
import rdhxb.whitelistservice.repository.WlRepository;
import rdhxb.whitelistservice.wlMapper.WlMapper;

import java.io.IOException;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class ServiceTest {

    @Mock
    WlClient wlClient;
    @Mock
    WlRepository wlRepository;
    @Mock
    WlMapper wlMapper;

    @InjectMocks
    WlService wlService;

    @Test
    public void saveNewDataToDb(){
        UUID id = UUID.randomUUID();
        String nipNum = "000000000";
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setNIP(nipNum);
        nipMessage.setRequestId(id);

        WlModel wlModel = new WlModel();
        wlModel.setNip(nipNum);
        wlModel.setRequestId(id);

        when(wlMapper.toWlModel(any(), any())).thenReturn(wlModel);

        RepliesModel replies = wlService.receiveNipNumber(nipMessage);

        verify(wlRepository).save(wlModel);

        assertEquals(Status.SUCCESS, replies.getStatus());
        assertEquals(Source.WL, replies.getSource());
        assertEquals(id, replies.getRequestId());

    }

    @Test
    public void refreshDataInDb(){
        UUID id = UUID.randomUUID();
        String nipNum = "000000000";
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setNIP(nipNum);
        nipMessage.setRequestId(id);

        WlModel wlModel = new WlModel();
        wlModel.setNip(nipNum);
        wlModel.setRequestId(id);

        WlModel dataInDb = new WlModel();
        dataInDb.setNip(nipNum);
        dataInDb.setRequestId(UUID.randomUUID());


        when(wlMapper.toWlModel(any(), any())).thenReturn(wlModel);

        when(wlRepository.getWlModelByNip(nipNum)).thenReturn(dataInDb);

        RepliesModel replies = wlService.receiveNipNumber(nipMessage);


        verify(wlRepository).save(wlModel);
        verify(wlRepository).delete(dataInDb);


        assertEquals(Status.SUCCESS, replies.getStatus());
        assertEquals(Source.WL, replies.getSource());
        assertEquals(id, replies.getRequestId());

    }

    @Test
    public void shouldReturnFailedWhenNipIsNull(){
        UUID id = UUID.randomUUID();
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setRequestId(id);

        RepliesModel replies = wlService.receiveNipNumber(nipMessage);

        assertEquals(Status.FAILED, replies.getStatus());
        assertEquals(Source.WL, replies.getSource());
        assertEquals(id, replies.getRequestId());
        assertTrue(replies.getErrorMessage().contains("NIP"));
        assertEquals(ErrorCode.INVALID_INPUT, replies.getErrorCode());
        assertNull(replies.getPayload());
        verifyNoInteractions(wlClient, wlMapper, wlRepository);

    }

    @Test
    public void returnFailedWhenClientThrowsPermanent() throws PermanentApiException, IOException, InterruptedException {
        UUID id = UUID.randomUUID();
        String nipNum = "000000000";
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setNIP(nipNum);
        nipMessage.setRequestId(id);

        when(wlClient.getData(nipNum)).thenThrow(new PermanentApiException("API error", ErrorCode.RATE_LIMIT));

        RepliesModel replies = wlService.receiveNipNumber(nipMessage);

        verify(wlRepository, never()).save(any());

        assertEquals(Status.FAILED, replies.getStatus());
        assertEquals(Source.WL, replies.getSource());
        assertEquals(id, replies.getRequestId());
        assertEquals("API error", replies.getErrorMessage());
        assertEquals(ErrorCode.RATE_LIMIT, replies.getErrorCode());
        assertNull(replies.getPayload());

    }

    @Test
    public void throwTransientWhenClientThrowsIOException() throws TransientApiException, IOException, InterruptedException, PermanentApiException {
        UUID id = UUID.randomUUID();
        String nipNum = "000000000";
        NIPMessage nipMessage = new NIPMessage();

        nipMessage.setNIP(nipNum);
        nipMessage.setRequestId(id);

        when(wlClient.getData(nipNum)).thenThrow(new IOException("timeout"));


        TransientApiException tx = assertThrows(TransientApiException.class, () -> wlService.receiveNipNumber(nipMessage));
        assertEquals(ErrorCode.UNAVAILABLE, tx.getErrorCode());
        verifyNoInteractions(wlRepository);

    }

    @Test
    // API answered 200 but without a subject = NIP not in the register
    public void shouldReturnNotFoundWhenMapperReturnsNull(){
        UUID id = UUID.randomUUID();
        String nipNum = "000000000";
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setNIP(nipNum);
        nipMessage.setRequestId(id);

        when(wlMapper.toWlModel(any(), any())).thenReturn(null);

        RepliesModel replies = wlService.receiveNipNumber(nipMessage);

        assertEquals(Status.NOT_FOUND, replies.getStatus());
        assertEquals(Source.WL, replies.getSource());
        assertEquals(id, replies.getRequestId());
        assertTrue(replies.getErrorMessage().contains(nipNum));
        assertEquals(ErrorCode.NOT_FOUND, replies.getErrorCode());
        assertNull(replies.getPayload());
        verify(wlRepository, never()).save(any());
        verify(wlRepository, never()).delete(any());

    }

    @Test
    public void refreshDoesNothingWhenOldDataIsNull(){
        WlModel freshData = new WlModel();

        wlService.refreshWlData(null, freshData);

        verify(wlRepository, never()).delete(any());
        verify(wlRepository, never()).save(any());

    }

    @Test
    public void refreshDoesNotSaveWhenDeleteThrows(){
        WlModel oldData = new WlModel();
        WlModel freshData = new WlModel();

        doThrow(new RuntimeException("DB error")).when(wlRepository).delete(oldData);

        assertDoesNotThrow(() -> wlService.refreshWlData(oldData, freshData));

        verify(wlRepository, never()).save(any());

    }
}
