package rdhxb.raportservice.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import rdhxb.common.base.Source;
import rdhxb.raportservice.dto.RaportDto;
import rdhxb.raportservice.dto.RaportSourceDto;
import rdhxb.raportservice.model.GeneratedFrom;
import rdhxb.raportservice.model.RaportStatus;
import rdhxb.raportservice.model.SourceStatus;
import rdhxb.raportservice.service.RaportPdfService;
import rdhxb.raportservice.service.RaportService;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(RaportController.class)
public class RaportControllerTest {

    @Autowired
    MockMvc mockMvc;
    @MockitoBean
    RaportService raportService;
    @MockitoBean
    RaportPdfService raportPdfService;

    @Test
    void shouldStartKrsRaport() throws Exception {
        // given
        String krs = "0000011111";
        UUID requestId = UUID.randomUUID();
        when(raportService.sendKrsToExchanger(krs)).thenReturn(requestId);

        // when & then
        mockMvc.perform(post("/raports/krs/" + krs))
                .andExpect(status().isOk())
                .andExpect(content().string("\"" + requestId + "\""));

        verify(raportService).sendKrsToExchanger(krs);
    }

    @Test
    void shouldReturnRaportAsJson() throws Exception {
        // given
        UUID requestId = UUID.randomUUID();
        RaportDto raportDto = new RaportDto(
                requestId,
                RaportStatus.DONE,
                Instant.now(),
                List.of(new RaportSourceDto(Source.KRS, SourceStatus.SUCCESS, null, "{\"a\":1}",null)),
                GeneratedFrom.KRS,
                "0000011111",
                "1234567890"
        );
        when(raportService.getRaport(requestId)).thenReturn(raportDto);

        // when & then
        mockMvc.perform(get("/raports/" + requestId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"))
                .andExpect(jsonPath("$.krsNumber").value("0000011111"))
                .andExpect(jsonPath("$.raportSources[0].payload.a").value(1));
    }

    @Test
    void shouldReturn404WhenRaportNotFound() throws Exception {
        // given
        UUID requestId = UUID.randomUUID();
        when(raportService.getRaport(requestId)).thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND));

        // when & then
        mockMvc.perform(get("/raports/" + requestId))
                .andExpect(status().isNotFound());
    }

    @Test
    void shouldReturnPdfFile() throws Exception {
        // given
        UUID requestId = UUID.randomUUID();
        byte[] pdf = "%PDF-test".getBytes();
        when(raportPdfService.generate(requestId)).thenReturn(pdf);

        // when & then
        mockMvc.perform(get("/raports/" + requestId + "/pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("raport-" + requestId + ".pdf")))
                .andExpect(content().bytes(pdf));
    }
}
