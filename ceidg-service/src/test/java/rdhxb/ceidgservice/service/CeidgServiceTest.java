package rdhxb.ceidgservice.service;


import rdhxb.common.base.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import rdhxb.ceidgservice.ceidgMapper.CeidgMapper;
import rdhxb.ceidgservice.client.CeidgClient;
import rdhxb.ceidgservice.dto.CeidgApiResponse;
import rdhxb.ceidgservice.entity.CeidgModel;
import rdhxb.ceidgservice.repostory.CeidgRepository;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.ceidg.CeidgData;
import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.nip.NIPMessage;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class CeidgServiceTest {

    @Mock
    CeidgClient ceidgClient;
    @Mock
    CeidgMapper mapper;
    @Mock
    CeidgRepository repository;

    @InjectMocks
    CeidgService service;

    @Test
    void shouldReturnNotFoundWhenClientReturnsNull() throws PermanentApiException, IOException, InterruptedException {

        // given
        String nip = "12334567891";
        NIPMessage mess = new NIPMessage();
        mess.setNIP(nip);
        UUID requestId = UUID.randomUUID();
        mess.setRequestId(requestId);
        when(ceidgClient.getData(nip)).thenReturn(null);

        // when
        RepliesModel result = service.receiveNipNumber(mess);


        // then
        assertThat(result.getStatus()).isEqualTo(Status.NOT_FOUND);
        assertThat(result.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND);
        assertThat(result.getRequestId()).isEqualTo(requestId);
        verifyNoInteractions(repository, mapper);
    }

    @Test
    void shouldReturnSuccessWithCeidgData() throws PermanentApiException, IOException, InterruptedException {
        // given
        String nip = "12334567891";
        NIPMessage mess = new NIPMessage();
        mess.setNIP(nip);
        UUID requestId = UUID.randomUUID();
        mess.setRequestId(requestId);

        CeidgApiResponse apiResponse = new CeidgApiResponse(List.of());
        CeidgModel model = new CeidgModel();
        model.setNip(nip);
        CeidgData ceidgData = mock(CeidgData.class);

        when(ceidgClient.getData(nip)).thenReturn(apiResponse);
        when(mapper.toCeidgModel(apiResponse, requestId)).thenReturn(model);
        when(mapper.toCeidgData(model)).thenReturn(ceidgData);

        // when
        RepliesModel result = service.receiveNipNumber(mess);

        // then
        assertThat(result.getStatus()).isEqualTo(Status.SUCCESS);
        assertThat(result.getSource()).isEqualTo(Source.CEIDG);
        assertThat(result.getRequestId()).isEqualTo(requestId);
        assertThat(result.getPayload()).isSameAs(ceidgData);
        assertThat(result.getErrorMessage()).isEmpty();
        verify(repository).save(model);
    }

    @Test
    void replaceDataIfExist_shouldReuseIdOfExistingRecord() {
        // given
        String nip = "1234567890";
        UUID oldId = UUID.randomUUID();

        CeidgModel oldData = new CeidgModel();
        oldData.setId(oldId);
        oldData.setNip(nip);

        CeidgModel newData = new CeidgModel();
        newData.setNip(nip);

        when(repository.findByNip(nip)).thenReturn(oldData);

        // when
        service.replaceDataIfExist(newData);

        // then
        ArgumentCaptor<CeidgModel> captor = ArgumentCaptor.forClass(CeidgModel.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue()).isSameAs(newData);
        assertThat(captor.getValue().getId()).isEqualTo(oldId);
    }
}
