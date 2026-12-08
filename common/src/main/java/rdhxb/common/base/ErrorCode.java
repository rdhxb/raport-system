package rdhxb.common.base;

// Why a source failed - frontend maps it to a user-friendly message
public enum ErrorCode {
    NOT_FOUND, RATE_LIMIT, UNAVAILABLE, TIMEOUT, AUTH, BAD_RESPONSE, INVALID_INPUT, INTERNAL;

    // Default mapping of an unexpected HTTP status from an external API
    public static ErrorCode fromHttpStatus(int status) {
        if (status == 404) return NOT_FOUND;
        if (status == 429) return RATE_LIMIT;
        if (status == 401 || status == 403) return AUTH;
        if (status == 400) return INVALID_INPUT;
        if (status >= 500) return UNAVAILABLE;
        return BAD_RESPONSE;
    }
}
