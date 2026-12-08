package rdhxb.raportservice.integration;


import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.FanoutExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.utility.DockerImageName;
import rdhxb.common.base.ErrorCode;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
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
import rdhxb.raportservice.service.RaportService;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@Testcontainers
@SpringBootTest(properties = "raport.pending-check-cron=-")
public class RabbitMqQueuesTest {

    @Container
    @ServiceConnection
    static RabbitMQContainer rabbit = new RabbitMQContainer(DockerImageName.parse("rabbitmq:4-management-alpine"));
    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"));

    @Autowired
    RabbitTemplate rabbitTemplate;

    @Autowired
    RaportService raportService;

    @Autowired
    RaportRepository raportRepository;
    @Autowired
    RaportSourceRepository raportSourceRepository;

    // declares queues/bindings on the broker
    @Autowired
    AmqpAdmin amqpAdmin;

    // test-only queues - in production these are bound by krs/crbr and finance services
    static final String TEST_REQUESTS_QUEUE = "test.raport-requests";
    static final String TEST_FINANCE_QUEUE = "test.finance";
    // how long to wait for a message before receiveAndConvert returns null
    static final long RECEIVE_TIMEOUT_MS = 5000;
    static final ParameterizedTypeReference<KRSNumberModel> KRS_MESSAGE_TYPE = new ParameterizedTypeReference<>() {};
    static final String TEST_NIP_QUEUE = "test.nip-krs";
    static final ParameterizedTypeReference<NIPMessage> NIP_MESSAGE_TYPE = new ParameterizedTypeReference<>() {};

    @BeforeEach
    void setUp(){
        raportSourceRepository.deleteAll();
        raportRepository.deleteAll();

        Queue requestsQueue = new Queue(TEST_REQUESTS_QUEUE);
        amqpAdmin.declareQueue(requestsQueue);
        amqpAdmin.declareBinding(BindingBuilder.bind(requestsQueue)
                .to(new FanoutExchange(RabbitMqConfig.REQUESTS_EXCHANGE)));

        Queue financeQueue = new Queue(TEST_FINANCE_QUEUE);
        amqpAdmin.declareQueue(financeQueue);
        amqpAdmin.declareBinding(BindingBuilder.bind(financeQueue)
                .to(new DirectExchange(FinanceRabbit.EXCHANGE))
                .with(FinanceRabbit.ROUTING_KEY));

        // in production wl-service binds here; "nip.krs" = NIP found in the KRS reply
        Queue nipQueue = new Queue(TEST_NIP_QUEUE);
        amqpAdmin.declareQueue(nipQueue);
        amqpAdmin.declareBinding(BindingBuilder.bind(nipQueue)
                .to(new TopicExchange(RabbitMqConfig.NIP_EXCHANGER))
                .with("nip.krs"));

        // leftovers from a previous test must not be read by the next one
        amqpAdmin.purgeQueue(TEST_REQUESTS_QUEUE, false);
        amqpAdmin.purgeQueue(TEST_FINANCE_QUEUE, false);
        amqpAdmin.purgeQueue(TEST_NIP_QUEUE, false);
    }

    @Test
    void rabbitConnected(){
        assertThat(rabbit.isCreated()).isTrue();
        assertThat(rabbit.isRunning()).isTrue();
    }

    @Test
    void shouldSendKrsMessToExchanger(){
        String krsNum = "0000012345";

        UUID requestId = raportService.sendKrsToExchanger(krsNum);

        // 1. message on the fanout requests exchange (krs + crbr services listen here)
        // target type given explicitly - without it the converter reads the class from the __TypeId__ header
        // and rejects it, because Spring AMQP 4 trusts only java.util/java.lang by default
        KRSNumberModel krsMessage = rabbitTemplate.receiveAndConvert(TEST_REQUESTS_QUEUE, RECEIVE_TIMEOUT_MS, KRS_MESSAGE_TYPE);
        assertThat(krsMessage).isNotNull();
        assertThat(krsMessage.getId()).isEqualTo(requestId);
        assertThat(krsMessage.getKrsNum()).isEqualTo(krsNum);

        // 2. the same message on the finance exchange with the finance routing key
        KRSNumberModel financeMessage = rabbitTemplate.receiveAndConvert(TEST_FINANCE_QUEUE, RECEIVE_TIMEOUT_MS, KRS_MESSAGE_TYPE);
        assertThat(financeMessage).isNotNull();
        assertThat(financeMessage.getId()).isEqualTo(requestId);

        // 3. raport + PENDING sources saved in the database
        Raport raport = raportRepository.findById(requestId).orElseThrow();
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.IN_PROGRESS);
        assertThat(raport.getKrsNumber()).isEqualTo(krsNum);
        assertThat(raport.getGeneratedFrom()).isEqualTo(GeneratedFrom.KRS);

        // exactly 3 sources were created - no extra ones (e.g. WL is added later, after the KRS reply)
        List<RaportSource> sources = raportSourceRepository.findAll();
        assertThat(sources).hasSize(3);

        RaportSource krsSource = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.KRS).orElseThrow();
        assertThat(krsSource.getStatus()).isEqualTo(SourceStatus.PENDING);

        RaportSource crbrSource = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.CRBR).orElseThrow();
        assertThat(crbrSource.getStatus()).isEqualTo(SourceStatus.PENDING);

        RaportSource financeSource = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.FINANCE).orElseThrow();
        assertThat(financeSource.getStatus()).isEqualTo(SourceStatus.PENDING);
    }


    @Test
    void shouldMarkSourceSuccessWhenReplyArrives(){
        String krsNum = "0000001234";
        UUID raportId = raportService.sendKrsToExchanger(krsNum);

        RepliesModel reply = new RepliesModel();
        reply.setStatus(Status.SUCCESS);
        reply.setSource(Source.CRBR);
        reply.setRequestId(raportId);
        reply.setPayload(Map.of("test", "values"));
        rabbitTemplate.convertAndSend(RabbitMqConfig.REPLIES, reply);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
                    RaportSource crbr = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.CRBR).orElseThrow();
                    assertThat(crbr.getStatus()).isEqualTo(SourceStatus.SUCCESS);
                }
        );

        RaportSource krs = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.KRS).orElseThrow();
        assertThat(krs.getStatus()).isEqualTo(SourceStatus.PENDING);

        Raport raport = raportRepository.findById(raportId).orElseThrow();
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.IN_PROGRESS);

    }

    @Test
    void shouldMarkRaportDoneWhenAllSourcesReceived(){
        String krsNum = "0000001234";
        UUID raportId = raportService.sendKrsToExchanger(krsNum);

        sendReply(raportId, Source.KRS, Status.SUCCESS,Map.of("test", "value"),null);

        sendReply(raportId, Source.CRBR, Status.SUCCESS,Map.of("test", "value"),null);

        sendReply(raportId, Source.FINANCE, Status.SUCCESS,Map.of("test", "value"),null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            Raport raport = raportRepository.findById(raportId).orElseThrow();
            assertThat(raport.getStatus()).isEqualTo(RaportStatus.DONE);
            assertThat(raport.getCompletedAt()).isNotNull();
            }
        );

    }

    @Test
    void shouldMarkSourceFailedWhenFailedReplyArrives(){
        UUID raportId = raportService.sendKrsToExchanger("0000001234");

        sendReply(raportId, Source.FINANCE, Status.FAILED, null, "API timeout", ErrorCode.TIMEOUT);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            RaportSource finance = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.FINANCE).orElseThrow();
            assertThat(finance.getStatus()).isEqualTo(SourceStatus.FAILED);
        });

        RaportSource finance = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.FINANCE).orElseThrow();
        assertThat(finance.getErrorMessage()).isEqualTo("API timeout");
        assertThat(finance.getErrorCode()).isEqualTo(ErrorCode.TIMEOUT);
        assertThat(finance.getReceivedAt()).isNotNull();

        // KRS and CRBR still PENDING, so the raport is not finished
        Raport raport = raportRepository.findById(raportId).orElseThrow();
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.IN_PROGRESS);
    }

    @Test
    void shouldMarkSourceSkippedWhenNotFoundReplyArrives(){
        UUID raportId = raportService.sendKrsToExchanger("0000001234");

        sendReply(raportId, Source.CRBR, Status.NOT_FOUND, null, null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            RaportSource crbr = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.CRBR).orElseThrow();
            assertThat(crbr.getStatus()).isEqualTo(SourceStatus.SKIPPED);
        });

        Raport raport = raportRepository.findById(raportId).orElseThrow();
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.IN_PROGRESS);
    }

    @Test
    void shouldStartNipPathWhenKrsReplyContainsNip(){
        UUID raportId = raportService.sendKrsToExchanger("0000001234");

        // payload is converted to KrsData inside the service - only "nip" matters here
        sendReply(raportId, Source.KRS, Status.SUCCESS, Map.of("nip", "1234567890"), null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                assertThat(raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.WL)).isPresent()
        );

        RaportSource wl = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.WL).orElseThrow();
        assertThat(wl.getStatus()).isEqualTo(SourceStatus.PENDING);

        RaportSource krs = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.KRS).orElseThrow();
        assertThat(krs.getStatus()).isEqualTo(SourceStatus.SUCCESS);

        // NIP from the KRS payload saved on the raport; WL/CRBR/FINANCE still pending
        Raport raport = raportRepository.findById(raportId).orElseThrow();
        assertThat(raport.getNipNumber()).isEqualTo("1234567890");
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.IN_PROGRESS);

        // NIP message sent to the nip exchanger with the "nip.krs" routing key
        NIPMessage nipMessage = rabbitTemplate.receiveAndConvert(TEST_NIP_QUEUE, RECEIVE_TIMEOUT_MS, NIP_MESSAGE_TYPE);
        assertThat(nipMessage).isNotNull();
        assertThat(nipMessage.getRequestId()).isEqualTo(raportId);
        assertThat(nipMessage.getNIP()).isEqualTo("1234567890");
    }

    @Test
    void shouldNotStartNipPathWhenKrsReplyHasNoNip(){
        UUID raportId = raportService.sendKrsToExchanger("0000001234");

        sendReply(raportId, Source.KRS, Status.SUCCESS, Map.of("test", "value"), null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            RaportSource krs = raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.KRS).orElseThrow();
            assertThat(krs.getStatus()).isEqualTo(SourceStatus.SUCCESS);
        });

        assertThat(raportSourceRepository.findByRaportRequestIdAndSource(raportId, Source.WL)).isEmpty();

        Raport raport = raportRepository.findById(raportId).orElseThrow();
        assertThat(raport.getNipNumber()).isNull();

        // the listener has already finished, so a NIP message would already be in the queue - short timeout is enough
        NIPMessage nipMessage = rabbitTemplate.receiveAndConvert(TEST_NIP_QUEUE, 500, NIP_MESSAGE_TYPE);
        assertThat(nipMessage).isNull();
    }

    @Test
    void shouldMarkRaportDoneWhenSudopRequestedDuringProcessing(){
        String krs = "1231231231";
        UUID requestId = raportService.sendKrsToExchanger(krs);

        sendReply(requestId,Source.KRS, Status.SUCCESS, Map.of("nip", "1233455677"),null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            assertThat(raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.WL)).isPresent();

            }
        );
        raportService.requestSudop(requestId);

        sendReply(requestId,Source.WL, Status.SUCCESS, Map.of("te", "st"),null);
        sendReply(requestId,Source.CRBR, Status.SUCCESS, Map.of("te", "st"),null);
        sendReply(requestId,Source.FINANCE, Status.SUCCESS, Map.of("te", "st"),null);
        sendReply(requestId,Source.SUDOP, Status.SUCCESS, Map.of("te", "st"),null);

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> {
            RaportSource sudop = raportSourceRepository.findByRaportRequestIdAndSource(requestId, Source.SUDOP).orElseThrow();
            assertThat(sudop.getStatus()).isEqualTo(SourceStatus.SUCCESS);
        });

        Raport raport = raportRepository.findById(requestId).orElseThrow();
        assertThat(raport.getStatus()).isEqualTo(RaportStatus.DONE);
        assertThat(raport.getCompletedAt()).isNotNull();




    }

    // pretends to be another service answering on the replies queue
    private void sendReply(UUID raportId, Source source, Status status, Object payload, String errorMessage){
        sendReply(raportId, source, status, payload, errorMessage, null);
    }

    private void sendReply(UUID raportId, Source source, Status status, Object payload, String errorMessage, ErrorCode errorCode){
        RepliesModel reply = new RepliesModel();
        reply.setRequestId(raportId);
        reply.setSource(source);
        reply.setStatus(status);
        reply.setPayload(payload);
        reply.setErrorMessage(errorMessage);
        reply.setErrorCode(errorCode);
        rabbitTemplate.convertAndSend(RabbitMqConfig.REPLIES, reply);
    }



}
