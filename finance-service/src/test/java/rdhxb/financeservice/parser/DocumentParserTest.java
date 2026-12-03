package rdhxb.financeservice.parser;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.xml.sax.SAXException;
import rdhxb.financeservice.parser.jednostkainna.JednostkaInnaParser;
import rdhxb.financeservice.parser.jednostkamala.JednostkaMalaParser;

import java.io.ByteArrayInputStream;
import java.io.InputStream;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.verifyNoInteractions;

@ExtendWith(MockitoExtension.class)
public class DocumentParserTest {

    @Mock
    JednostkaInnaParser jednostkaInnaParser;
    @Mock
    JednostkaMalaParser jednostkaMalaParser;

    @InjectMocks
    DocumentParser parser;

    @Test
    void shouldRejectXmlWithDoctype() {
        String xml = """
                <?xml version="1.0"?>
                <!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
                <Dokument>&xxe;</Dokument>
                """;

        assertThrows(SAXException.class, () -> parser.parseDocument(stream(xml)));
        verifyNoInteractions(jednostkaInnaParser, jednostkaMalaParser);
    }

    @Test
    void shouldThrowForUnsupportedStatementType() {
        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> parser.parseDocument(stream("<Cos/>"))
        );

        assertThat(ex.getMessage()).isEqualTo("Unsupported statement type: Cos");
    }

    @Test
    void shouldThrowWhenDokumentHasNoTresc() {
        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> parser.parseDocument(stream("<Dokument/>"))
        );

        assertThat(ex.getMessage()).isEqualTo("Unknown statement type");
    }

    private InputStream stream(String xml) {
        return new ByteArrayInputStream(xml.getBytes(UTF_8));
    }
}
