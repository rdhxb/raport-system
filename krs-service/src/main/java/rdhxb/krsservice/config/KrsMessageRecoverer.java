package rdhxb.krsservice.config;

import rdhxb.common.exception.TransientApiException;
import rdhxb.common.base.ErrorCode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.rabbit.retry.MessageRecoverer;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.stereotype.Component;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.krs.KRSNumberModel;

// Called once after all retries are exhausted:
// sends a FAILED reply to raport-service, then rejects the message so it lands in the DLQ.
@Component
@RequiredArgsConstructor
@Slf4j
public class KrsMessageRecoverer implements MessageRecoverer {

    private final RabbitTemplate template;
    private final MessageConverter converter;

    @Override
    public void recover(Message message, Throwable cause) {
        try {
            KRSNumberModel krsMessage = (KRSNumberModel) converter.fromMessage(message);

            RepliesModel replies = new RepliesModel();
            replies.setRequestId(krsMessage.getId());
            replies.setSource(Source.KRS);
            replies.setStatus(Status.FAILED);
            replies.setErrorMessage(rootMessage(cause));
            replies.setErrorCode(rootErrorCode(cause));

            template.convertAndSend("", RabbitMqConfig.REPLIES, replies);
        } catch (Exception e) {
            log.error("Failed to send FAILED reply to raport-service", e);
        }

        // Always reject (even if the reply failed) so the message is not lost but goes to the DLQ
        throw new AmqpRejectAndDontRequeueException(cause);
    }

    // Transient errors carry their own code; anything else that exhausted retries is our bug
    private ErrorCode rootErrorCode(Throwable cause) {
        for (Throwable t = cause; t != null; t = t.getCause()) {
            if (t instanceof TransientApiException e) {
                return e.getErrorCode();
            }
        }
        return ErrorCode.INTERNAL;
    }

    private String rootMessage(Throwable cause) {
        Throwable inner = cause.getCause();
        return inner != null ? inner.getMessage() : cause.getMessage();
    }
}
