package rdhxb.raportservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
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
import java.util.*;


@Slf4j
@Service
@RequiredArgsConstructor
public class RaportService {

    private final RabbitTemplate rabbitTemplate;
    private final ObjectMapper mapper;
    private final RaportRepository raportRepository;
    private final RaportSourceRepository raportSourceRepository;
    private final RaportSourceToSummaryDataService summaryDataService;

    public UUID sendKrsToExchanger(String krs){
        KRSNumberModel krsMessage = new KRSNumberModel();
        krsMessage.setId(UUID.randomUUID());
        krsMessage.setKrsNum(krs);

        Raport raport = generateRaport(krsMessage.getId(),krsMessage.getKrsNum(),null,GeneratedFrom.KRS);

        generateRaportSource(raport,Source.KRS);
        generateRaportSource(raport,Source.CRBR);
        generateRaportSource(raport,Source.FINANCE);

        rabbitTemplate.convertAndSend(RabbitMqConfig.REQUESTS_EXCHANGE,"",krsMessage);
        rabbitTemplate.convertAndSend(FinanceRabbit.EXCHANGE,FinanceRabbit.ROUTING_KEY,krsMessage);
        return raport.getRequestId();
    }

    public void sendNipToExchangerFromKrs(UUID requestId, String nip){
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setRequestId(requestId);
        nipMessage.setNIP(nip);

        generateRaportSource(raportRepository.findById(requestId).orElseThrow(), Source.WL);

        rabbitTemplate.convertAndSend(RabbitMqConfig.NIP_EXCHANGER,"nip.krs",nipMessage);
    }

    public UUID sendNipToExchangerDirectly(String nip){
        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setRequestId(UUID.randomUUID());
        nipMessage.setNIP(nip);

        Raport raport = generateRaport(nipMessage.getRequestId(),null,nipMessage.getNIP(),GeneratedFrom.NIP);

        generateRaportSource(raport,Source.CEIDG);
        generateRaportSource(raport,Source.WL);

        rabbitTemplate.convertAndSend(RabbitMqConfig.NIP_EXCHANGER,"nip.direct",nipMessage);

        return raport.getRequestId();
    }

    @RabbitListener(queues = RabbitMqConfig.REPLIES)
    @Transactional
    public void getReplies(RepliesModel replies){
        if (replies == null){
            return;
        }
        if (replies.getSource() == null){
            return;
        }
        switch (replies.getStatus()){
            case SUCCESS -> {
                Source source = replies.getSource();
                switch (source){
                    case KRS, CRBR, WL, CEIDG, SUDOP , AI, FINANCE -> completeSource(replies);
                    default -> log.error("getReplies does not catch response ! default logic !");
                }
            }
            case NOT_FOUND -> notFoundSource(replies);
            case FAILED -> failSource(replies);
            case null, default -> log.error("Unknown status for requestId : " + replies.getRequestId());
        }
    }

    public void markDoneIfComplete(UUID requestId){
        boolean isAnyPending = raportSourceRepository.existsByRaportRequestIdAndStatus(requestId, SourceStatus.PENDING);
        if (isAnyPending){
            return;
        }
        raportRepository.findById(requestId).ifPresent(raport -> {
            // Already DONE (duplicate or late reply) - keep the original completedAt
            if (raport.getStatus() == RaportStatus.DONE) {
                return;
            }
            raport.setStatus(RaportStatus.DONE);
            raport.setCompletedAt(Instant.now());
            log.info("Raport {} DONE", requestId);
        });
    }

    private void completeSource(RepliesModel replies){
        try {
            handleStatus(replies, SourceStatus.SUCCESS);

            if (replies.getSource() == Source.KRS) {
                KrsData krsData = mapper.convertValue(replies.getPayload(), KrsData.class);
                String nip = krsData.nip();
                if (nip != null && !nip.isBlank()) {
                    Raport raport = raportRepository.findById(replies.getRequestId()).orElseThrow();
                    Optional<RaportSource> wlRaportSource = raportSourceRepository.findByRaportRequestIdAndSource(replies.getRequestId(),Source.WL);
                    if (wlRaportSource.isEmpty()){
                        sendNipToExchangerFromKrs(replies.getRequestId(), nip);
                    }

                    raport.setNipNumber(nip);
                }
            }
            if (replies.getSource() != Source.SUDOP) {
                markDoneIfComplete(replies.getRequestId());
            }
        } catch (Exception e) {
            log.error("Could not handle SUCCESS reply, requestId: {} source: {}", replies.getRequestId(), replies.getSource(), e);
        }
    }

    private void failSource(RepliesModel replies){
            try {
                handleStatus(replies, SourceStatus.FAILED);

                if (replies.getSource() != Source.SUDOP) {
                    markDoneIfComplete(replies.getRequestId());
                }
            }catch (Exception e){
                log.error("Could not handle FAILED reply, requestId: {} source: {}", replies.getRequestId(), replies.getSource(), e);
            }


    }

    private void notFoundSource(RepliesModel replies){
        try {
            handleStatus(replies, SourceStatus.SKIPPED);

            if (replies.getSource() != Source.SUDOP) {
                markDoneIfComplete(replies.getRequestId());
            }
        }catch (Exception e){
            log.error("Could not handle NOT_FOUND reply, requestId: {} source: {}", replies.getRequestId(), replies.getSource(), e);
        }
    }

    public RaportDto getRaport(UUID requestId){
        Raport raport = raportRepository.findById(requestId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        List<RaportSourceDto> sourceRaports = raportSourceRepository.findAllByRaport(raport);

        RaportDto raportDto = new RaportDto(
                requestId,
                raport.getStatus(),
                raport.getCompletedAt(),
                sourceRaports,
                raport.getGeneratedFrom(),
                raport.getKrsNumber(),
                raport.getNipNumber()
        );

        return raportDto;
    }

    public UUID requestSudop(UUID requestId){
        Raport raport = raportRepository.findById(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        if (raport.getNipNumber() == null){
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Raport has no NIP number");
        }

        Optional<RaportSource> existing = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.SUDOP);

        RaportSource raportSource;
        if (existing.isPresent()){
            raportSource = existing.get();
            if (raportSource.getStatus() != SourceStatus.FAILED){
                return raport.getRequestId();
            }
            raportSource.setErrorMessage(null);
            raportSource.setPayload(null);
            raportSource.setReceivedAt(null);
        }else {
            raportSource = new RaportSource();
            raportSource.setSource(Source.SUDOP);
            raportSource.setRaport(raport);
        }
        raportSource.setStatus(SourceStatus.PENDING);

        raportSourceRepository.save(raportSource);

        NIPMessage nipMessage = new NIPMessage();
        nipMessage.setNIP(raport.getNipNumber());
        nipMessage.setRequestId(requestId);
        rabbitTemplate.convertAndSend(RabbitMqConfig.SUDOP_EXCHANGER,"", nipMessage);

        return raport.getRequestId();
    }

    private void generateRaportSource(Raport raport, Source source){
        RaportSource raportSource = new RaportSource();
        raportSource.setSource(source);
        raportSource.setStatus(SourceStatus.PENDING);
        raportSource.setRaport(raport);

        raportSourceRepository.save(raportSource);
    }

    private Raport generateRaport(UUID requestId, String krsNum, String nipNumber, GeneratedFrom generatedFrom){
        Raport raport = new Raport();
        raport.setRequestId(requestId);
        raport.setStatus(RaportStatus.IN_PROGRESS);
        raport.setGeneratedFrom(generatedFrom);
        raport.setKrsNumber(krsNum);
        raport.setNipNumber(nipNumber);


        return raportRepository.save(raport);
    }

    private void handleStatus(RepliesModel replies, SourceStatus sourceStatus){
        RaportSource raportSource = raportSourceRepository.findByRaportRequestIdAndSource(replies.getRequestId(), replies.getSource()).orElseThrow();

        raportSource.setReceivedAt(Instant.now());
        raportSource.setPayload(mapper.writeValueAsString(replies.getPayload()));
        raportSource.setStatus(sourceStatus);
        raportSource.setErrorMessage(replies.getErrorMessage());
        raportSourceRepository.save(raportSource);
    }

    public UUID sendToSummary(UUID requestId){

        Raport raport = raportRepository.findById(requestId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        Optional<RaportSource> existing = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.AI);

        RaportSource raportSource;
        if (existing.isPresent()){
            raportSource = existing.get();
            if (raportSource.getStatus() != SourceStatus.FAILED){
                return raport.getRequestId();
            }
            raportSource.setErrorMessage(null);
            raportSource.setPayload(null);
            raportSource.setReceivedAt(null);

            raportSource.setStatus(SourceStatus.PENDING);
            raportSourceRepository.save(raportSource);
        }else {
            generateRaportSource(raport,Source.AI);
        }


        RaportDto raportDto = getRaport(requestId);
        SummaryData summaryData = summaryDataService.processRaport(raportDto, mapper);
        rabbitTemplate.convertAndSend(RabbitMqConfig.SUMMARY_EXCHANGE, "summKey", summaryData);

        return raport.getRequestId();
    }


}
