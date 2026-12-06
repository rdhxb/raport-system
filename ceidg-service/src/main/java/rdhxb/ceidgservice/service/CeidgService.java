package rdhxb.ceidgservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.stereotype.Service;
import rdhxb.ceidgservice.ceidgMapper.CeidgMapper;
import rdhxb.ceidgservice.dto.CeidgApiResponse;
import rdhxb.ceidgservice.entity.CeidgModel;
import rdhxb.ceidgservice.repostory.CeidgRepository;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.ceidg.CeidgData;
import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.exception.TransientApiException;
import rdhxb.common.nip.NIPMessage;
import rdhxb.ceidgservice.client.CeidgClient;
import rdhxb.ceidgservice.config.RabbitMqConfig;


import java.io.IOException;
import java.net.http.HttpConnectTimeoutException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class CeidgService {

    private final CeidgClient ceidgClient;
    private final CeidgMapper mapper;
    private final CeidgRepository ceidgRepository;

    @RabbitListener(queues = RabbitMqConfig.QUEUE)
    @SendTo(RabbitMqConfig.REPLIES)
    public RepliesModel receiveNipNumber(NIPMessage nipMessage){

        if (nipMessage.getNIP() == null){
            return prepRepliesModel(nipMessage,null,Status.FAILED, "No NIP number in message, for request id : " + nipMessage.getRequestId());
        }else {
            try {
                CeidgApiResponse data;
                try {
                    data = ceidgClient.getData(nipMessage.getNIP());
                }catch (InterruptedException e){
                    Thread.currentThread().interrupt();
                    throw new TransientApiException("Can't get data from API CEIDG : " + nipMessage.getNIP(), e);
                }catch (HttpConnectTimeoutException e){
                    // must be caught before IOException - host unreachable, not a slow server
                    throw new TransientApiException("Can't connect to API CEIDG (connect timeout) : " + nipMessage.getNIP(), e);
                }catch (IOException e){
                    throw new TransientApiException("Can't get data from API CEIDG : " + nipMessage.getNIP(), e);
                }

                if (data == null){
                    return prepRepliesModel(nipMessage,null,Status.NOT_FOUND, "CEIDG data not found for nip : " + nipMessage.getNIP());
                }
                CeidgModel ceidgModel = mapper.toCeidgModel(data,nipMessage.getRequestId());
                replaceDataIfExist(ceidgModel);
                CeidgData ceidgData = mapper.toCeidgData(ceidgModel);
                return prepRepliesModel(nipMessage, ceidgData, Status.SUCCESS, "");

            } catch (PermanentApiException e) {
                log.error(e.getMessage());
                return prepRepliesModel(nipMessage, null, Status.FAILED, e.getMessage());

            }
        }
    }

    public RepliesModel prepRepliesModel(NIPMessage nipMessage, CeidgData data, Status status, String errorMessage){

        RepliesModel repliesModel = new RepliesModel();
        repliesModel.setRequestId(nipMessage.getRequestId());
        repliesModel.setSource(Source.CEIDG);
        repliesModel.setStatus(status);
        repliesModel.setPayload(data);
        repliesModel.setErrorMessage(errorMessage);

        return repliesModel;
    }


    public void replaceDataIfExist(CeidgModel newData){
        CeidgModel oldData = ceidgRepository.findByNip(newData.getNip());
        if (oldData != null){
            UUID oldId = oldData.getId();
            newData.setId(oldId);
            ceidgRepository.save(newData);
        }else{
            ceidgRepository.save(newData);
        }

    }
}
