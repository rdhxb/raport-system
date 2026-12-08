package rdhxb.common.exception;

import lombok.Getter;
import rdhxb.common.base.ErrorCode;

@Getter
public class PermanentApiException extends Exception{

    private final ErrorCode errorCode;

    public PermanentApiException(String errorMessage, ErrorCode errorCode){
        super(errorMessage);
        this.errorCode = errorCode;
    }
}
