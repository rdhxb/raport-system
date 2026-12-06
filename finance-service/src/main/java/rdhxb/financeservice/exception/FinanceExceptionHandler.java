package rdhxb.financeservice.exception;

import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.xml.sax.SAXException;

import javax.xml.parsers.ParserConfigurationException;
import java.io.IOException;

@Slf4j
@RestControllerAdvice
public class FinanceExceptionHandler {

    // 4xx - client's fault, message is safe to show

    @ExceptionHandler
    public ProblemDetail handleBadXml(SAXException e){
        log.warn("Invalid XML uploaded: {}", e.getMessage());
        return problem(HttpStatus.BAD_REQUEST, "Invalid XML", e.getMessage());
    }

    @ExceptionHandler
    public ProblemDetail handleInvalidStatement(InvalidStatementException e){
        log.warn("Invalid statement uploaded: {}", e.getMessage());
        return problem(HttpStatus.BAD_REQUEST, "Invalid statement", e.getMessage());
    }

    @ExceptionHandler
    public ProblemDetail handleFileTooBig(MaxUploadSizeExceededException e){
        log.warn("Uploaded file too big: {}", e.getMessage());
        return problem(HttpStatus.CONTENT_TOO_LARGE, "File too big", "Uploaded file exceeds the size limit");
    }



    @ExceptionHandler
    public ProblemDetail handleStreamFail(IOException e){
        log.error("Failed to read uploaded file", e);
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "Server stream fail", "Internal error while reading the file");
    }

    @ExceptionHandler
    public ProblemDetail handleBadParserConf(ParserConfigurationException e){
        log.error("XML parser configuration error", e);
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "Parser configuration error", "Internal error while processing the file");
    }

    private ProblemDetail problem(HttpStatus status, String title, String detail){
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        return problem;
    }
}
