package rdhxb.financeservice.exception;

// Uploaded statement is valid XML but its content can't be used (unknown type, missing KRS/period).
public class InvalidStatementException extends IllegalArgumentException {
    public InvalidStatementException(String message) {
        super(message);
    }
}
