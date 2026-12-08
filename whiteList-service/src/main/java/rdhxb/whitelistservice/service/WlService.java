package rdhxb.whitelistservice.service;

import java.net.http.HttpTimeoutException;
import rdhxb.common.base.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.stereotype.Service;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.exception.PermanentApiException;
import rdhxb.common.exception.TransientApiException;
import rdhxb.common.nip.NIPMessage;
import rdhxb.whitelistservice.client.WlClient;
import rdhxb.whitelistservice.config.RabbitMqConfig;
import rdhxb.whitelistservice.entity.WlModel;
import rdhxb.whitelistservice.model.WlApiResponse;
import rdhxb.whitelistservice.repository.WlRepository;
import rdhxb.whitelistservice.wlMapper.WlMapper;

import java.io.IOException;
import java.net.http.HttpConnectTimeoutException;

@Slf4j
@Service
@RequiredArgsConstructor
public class WlService {

    private final WlClient wlClient;
    private final WlMapper wlMapper;
    private final WlRepository wlRepo;

    @RabbitListener(queues = RabbitMqConfig.QUEUE)
    @SendTo(RabbitMqConfig.REPLIES)
    public RepliesModel receiveNipNumber(NIPMessage nipMessage){

        RepliesModel replies = new RepliesModel();
        replies.setRequestId(nipMessage.getRequestId());
        replies.setSource(Source.WL);

        if (nipMessage.getNIP() == null){
            log.error("NIP number not found !!");
            replies.setErrorMessage("NIP number not provided !");
            replies.setErrorCode(ErrorCode.INVALID_INPUT);
            replies.setStatus(Status.FAILED);
            return replies;
        }

            try {
                WlApiResponse dataResponse;

                try {
                    dataResponse = wlClient.getData(nipMessage.getNIP());
                }catch (InterruptedException e){
                    Thread.currentThread().interrupt();
                    throw new TransientApiException("Can't get data from api WL : " + nipMessage.getNIP(), ErrorCode.INTERNAL, e);
                }catch (HttpConnectTimeoutException e){
                    // must be caught before IOException - host unreachable, not a slow server
                    throw new TransientApiException("Can't connect to api WL (connect timeout) : " + nipMessage.getNIP(), ErrorCode.UNAVAILABLE, e);
                }catch (IOException e){
                    // HttpTimeoutException = server connected but answered too slowly
                    ErrorCode code = e instanceof HttpTimeoutException ? ErrorCode.TIMEOUT : ErrorCode.UNAVAILABLE;
                    throw new TransientApiException("Can't get data from api WL : " + nipMessage.getNIP(), code, e);
                }

                WlModel model = wlMapper.toWlModel(dataResponse,nipMessage.getRequestId());
                WlModel dataInDb = wlRepo.getWlModelByNip(nipMessage.getNIP());

                if (model != null && model.getNip() != null) {
                    if (dataInDb == null) {
                        wlRepo.save(model);
                        log.info("New data fetch saving to db !");

                    } else {
                        refreshWlData(dataInDb, model);
                        log.info("Is in db refreshing data if not null ");

                    }
                    replies.setStatus(Status.SUCCESS);
                    replies.setPayload(wlMapper.toWlData(model));
                    return replies;
                }
            }catch (PermanentApiException e){
                log.error(e.getMessage());
                replies.setStatus(Status.FAILED);
                replies.setErrorMessage(e.getMessage());
                replies.setErrorCode(e.getErrorCode());
                replies.setPayload(null);
                return replies;
            }
            replies.setStatus(Status.NOT_FOUND);
            replies.setErrorMessage("No WL for NIP : " +  nipMessage.getNIP());
            replies.setErrorCode(ErrorCode.NOT_FOUND);
            return replies;
    }

    public void refreshWlData(WlModel oldData, WlModel freshData){


        try {
            if (oldData != null){
                wlRepo.delete(oldData);
                wlRepo.save(freshData);
            }
        }catch (Exception e){
            log.error(e.getMessage());
        }


    }
}
