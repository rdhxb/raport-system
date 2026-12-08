package rdhxb.common.exception;

import lombok.Getter;
import rdhxb.common.base.ErrorCode;

@Getter
public class TransientApiException extends RuntimeException {

    private final ErrorCode errorCode;

    public TransientApiException(String errorMessage, ErrorCode errorCode, Throwable cause) {
        super(errorMessage, cause);
        this.errorCode = errorCode;
    }
}
