package rdhxb.raportservice.service;

import org.junit.jupiter.api.Test;

import rdhxb.common.base.ErrorCode;
import rdhxb.common.base.Source;
import rdhxb.common.summary.SummaryData;
import rdhxb.raportservice.dto.RaportDto;
import rdhxb.raportservice.dto.RaportSourceDto;

import rdhxb.raportservice.model.GeneratedFrom;
import rdhxb.raportservice.model.RaportStatus;
import rdhxb.raportservice.model.SourceStatus;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

public class RaportSourceToSummaryDataServiceTest {

    ObjectMapper mapper = new ObjectMapper();
    RaportSourceToSummaryDataService service = new RaportSourceToSummaryDataService();

    UUID requestId = UUID.randomUUID();
    Instant completedAt = Instant.now();

    @Test
    void shouldMapPayloadsOfAllSourcesIntoSummaryData(){
        // given
        String krsPayload = """
                {
                  "nazwa": "Test sp. z o.o.",
                  "nip": "1234567890"
                }
                """;
        String wlPayload = """
                {
                  "name": "Test"
                }
                """;
        String ceidgPayload = """
                {
                  "nip": "1234567890",
                  "nazwa": "Test CEIDG"
                }
                """;
        String crbrPayload = """
                {
                  "krsNumber": "0000123456"
                }
                """;

        List<RaportSourceDto> sources = new ArrayList<>();
        sources.add(new RaportSourceDto(Source.KRS, SourceStatus.SUCCESS, null, krsPayload, null));
        sources.add(new RaportSourceDto(Source.WL, SourceStatus.SUCCESS, null, wlPayload, null));
        sources.add(new RaportSourceDto(Source.CEIDG, SourceStatus.SUCCESS, null, ceidgPayload, null));
        sources.add(new RaportSourceDto(Source.CRBR, SourceStatus.SUCCESS, null, crbrPayload, null));

        RaportDto raportDto = new RaportDto(requestId, RaportStatus.DONE, completedAt, sources,
                GeneratedFrom.KRS, "0000123456", "1234567890");

        // when
        SummaryData summaryData = service.processRaport(raportDto, mapper);

        // then
        assertThat(summaryData.getRequestId()).isEqualTo(requestId);
        assertThat(summaryData.getKrs().nazwa()).isEqualTo("Test sp. z o.o.");
        assertThat(summaryData.getWl().name()).isEqualTo("Test");
        assertThat(summaryData.getCeidg()).isNotNull();
        assertThat(summaryData.getCrbr()).isNotNull();
    }

    @Test
    void shouldIgnoreSourcesWithoutMapping(){
        // given
        List<RaportSourceDto> sources = List.of(
                new RaportSourceDto(Source.AI, SourceStatus.SUCCESS, null, "\"tekst\"", null),
                new RaportSourceDto(Source.FINANCE, SourceStatus.SUCCESS, null, "{\"anything\": 1}", null)
        );
        RaportDto raportDto = raportWithSources(sources);

        // when
        SummaryData summaryData = assertDoesNotThrow(() -> service.processRaport(raportDto, mapper));

        // then
        assertThat(summaryData.getRequestId()).isEqualTo(requestId);
        assertThat(summaryData.getKrs()).isNull();
        assertThat(summaryData.getWl()).isNull();
        assertThat(summaryData.getCeidg()).isNull();
        assertThat(summaryData.getCrbr()).isNull();
        assertThat(summaryData.getSudop()).isNull();
    }

    @Test
    void shouldHandleFailedAndPendingSources(){
        // given
        List<RaportSourceDto> sources = List.of(
                // FAILED source has text "null" as payload in db
                new RaportSourceDto(Source.KRS, SourceStatus.FAILED, "KRS API error", "null", ErrorCode.INTERNAL),
                // PENDING source has no payload at all (Java null)
                new RaportSourceDto(Source.CRBR, SourceStatus.PENDING, null, null, null)
        );
        RaportDto raportDto = raportWithSources(sources);

        // when
        SummaryData summaryData = assertDoesNotThrow(() -> service.processRaport(raportDto, mapper));

        // then
        assertThat(summaryData.getKrs()).isNull();
        assertThat(summaryData.getCrbr()).isNull();
    }

    @Test
    void shouldMapSudopPayload(){
        // given
        // sudop-service sends a list of granted aids, so payload is a JSON array
        String sudopPayload = """
                [
                  {
                    "dzienUdzieleniaPomocy": "2024-05-10",
                    "nazwaUdzielajacegoPomocy": "Urzad Miasta",
                    "wartoscBruttoPln": 15000.50
                  },
                  {
                    "dzienUdzieleniaPomocy": "2023-01-20",
                    "nazwaUdzielajacegoPomocy": "PARP",
                    "wartoscBruttoPln": 3000
                  }
                ]
                """;
        List<RaportSourceDto> sources = List.of(
                new RaportSourceDto(Source.SUDOP, SourceStatus.SUCCESS, null, sudopPayload, null)
        );
        RaportDto raportDto = raportWithSources(sources);

        // when
        SummaryData summaryData = assertDoesNotThrow(() -> service.processRaport(raportDto, mapper));

        // then
        assertThat(summaryData.getSudop()).isNotNull();
    }

    // builds a DONE raport with given sources, so each test only cares about sources
    private RaportDto raportWithSources(List<RaportSourceDto> sources){
        return new RaportDto(requestId, RaportStatus.DONE, completedAt, sources,
                GeneratedFrom.KRS, "0000123456", "1234567890");
    }
}

