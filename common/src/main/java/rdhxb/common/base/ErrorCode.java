package rdhxb.common.base;

// Why a source failed - frontend maps it to a user-friendly message
public enum ErrorCode {
    NOT_FOUND, RATE_LIMIT, UNAVAILABLE, TIMEOUT, AUTH, BAD_RESPONSE, INVALID_INPUT, INTERNAL
}
