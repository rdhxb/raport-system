package rdhxb.financeservice.service;

import rdhxb.common.base.ErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import rdhxb.common.base.RepliesModel;
import rdhxb.common.base.Source;
import rdhxb.common.base.Status;
import rdhxb.common.finance.FinanceTable;
import rdhxb.common.krs.KRSNumberModel;
import rdhxb.financeservice.dto.SprawozdanieDto.Metadane;
import rdhxb.financeservice.dto.SprawozdanieDto.Sprawozdanie;
import rdhxb.financeservice.entity.SprawozdanieModel;
import rdhxb.financeservice.mapper.FinanceMapper;
import rdhxb.financeservice.parser.DocumentParser;
import rdhxb.financeservice.repository.SprawozdanieRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class FinanceServiceTest {

    @Mock
    DocumentParser parser;
    @Mock
    SprawozdanieRepository repository;
    @Mock
    FinanceMapper mapper;

    @InjectMocks
    FinanceService service;

    String krs = "0000123456";
    LocalDate okresDo = LocalDate.of(2024, 12, 31);
    MockMultipartFile file = new MockMultipartFile("file", "spr.xml", "text/xml", "<xml/>".getBytes());

    @Test
    void getRequest_shouldReturnFailedWhenNoKrs() {
        RepliesModel result = service.getRequest(new KRSNumberModel(UUID.randomUUID(), null));

        assertThat(result.getStatus()).isEqualTo(Status.FAILED);
        assertThat(result.getErrorCode()).isEqualTo(ErrorCode.INVALID_INPUT);
        verifyNoInteractions(repository);
    }

    @Test
    void getRequest_shouldReturnNotFoundWhenNoStatements() {
        when(repository.findFirstByKrsOrderByOkresDoDesc(krs)).thenReturn(null);

        RepliesModel result = service.getRequest(new KRSNumberModel(UUID.randomUUID(), krs));

        assertThat(result.getStatus()).isEqualTo(Status.NOT_FOUND);
        assertThat(result.getErrorMessage()).contains(krs);
        assertThat(result.getErrorCode()).isEqualTo(ErrorCode.NOT_FOUND);
    }

    @Test
    void getRequest_shouldReturnFinanceTable() {
        UUID requestId = UUID.randomUUID();
        SprawozdanieModel spr2024 = new SprawozdanieModel();
        SprawozdanieModel spr2023 = new SprawozdanieModel();
        FinanceTable table = new FinanceTable("Firma", krs, "1234567890", List.of(), List.of(), List.of());

        when(repository.findFirstByKrsOrderByOkresDoDesc(krs)).thenReturn(spr2024);
        when(repository.findAllByKrsOrderByOkresDoDesc(krs)).thenReturn(List.of(spr2024, spr2023));
        when(mapper.toFinanceTable(anyList())).thenReturn(table);

        RepliesModel result = service.getRequest(new KRSNumberModel(requestId, krs));

        assertThat(result.getStatus()).isEqualTo(Status.SUCCESS);
        assertThat(result.getSource()).isEqualTo(Source.FINANCE);
        assertThat(result.getRequestId()).isEqualTo(requestId);
        assertThat(result.getPayload()).isSameAs(table);
        verify(mapper, times(2)).sprawozdanieModelToData(any());
    }

    @Test
    void getRequest_shouldReturnFailedWhenMapperThrows() {
        SprawozdanieModel spr = new SprawozdanieModel();
        when(repository.findFirstByKrsOrderByOkresDoDesc(krs)).thenReturn(spr);
        when(repository.findAllByKrsOrderByOkresDoDesc(krs)).thenReturn(List.of(spr));
        when(mapper.sprawozdanieModelToData(spr)).thenThrow(new RuntimeException("boom"));

        RepliesModel result = service.getRequest(new KRSNumberModel(UUID.randomUUID(), krs));

        assertThat(result.getStatus()).isEqualTo(Status.FAILED);
        assertThat(result.getErrorMessage()).isEqualTo("mapper or db fail !");
        assertThat(result.getErrorCode()).isEqualTo(ErrorCode.INTERNAL);
    }

    @Test
    void saveData_shouldAddNewStatement() throws Exception {
        when(parser.parseDocument(any())).thenReturn(sprawozdanie(krs, okresDo));
        when(repository.findByOkresDoAndKrs(okresDo, krs)).thenReturn(null);

        String result = service.saveData(file);

        ArgumentCaptor<SprawozdanieModel> captor = ArgumentCaptor.forClass(SprawozdanieModel.class);
        verify(repository).save(captor.capture());
        assertThat(result).isEqualTo("dodano dane dla roku 2024");
        assertThat(captor.getValue().getId()).isNull();
        assertThat(captor.getValue().getNazwaPliku()).isEqualTo("spr.xml");
        assertThat(captor.getValue().getKrs()).isEqualTo(krs);
    }

    @Test
    void shouldUpdateExistingStatementForSameYear() throws Exception {
        UUID existingId = UUID.randomUUID();
        SprawozdanieModel inDb = new SprawozdanieModel();
        inDb.setId(existingId);

        when(parser.parseDocument(any())).thenReturn(sprawozdanie(krs, okresDo));
        when(repository.findByOkresDoAndKrs(okresDo, krs)).thenReturn(inDb);

        String result = service.saveData(file);

        ArgumentCaptor<SprawozdanieModel> captor = ArgumentCaptor.forClass(SprawozdanieModel.class);
        verify(repository).save(captor.capture());
        assertThat(result).contains("2024");
        assertThat(captor.getValue().getId()).isEqualTo(existingId);
    }

    @Test
    void saveData_shouldThrowWhenNoKrs() throws Exception {
        when(parser.parseDocument(any())).thenReturn(sprawozdanie(null, okresDo));

        assertThrows(IllegalArgumentException.class, () -> service.saveData(file));
        verify(repository, never()).save(any());
    }

    private Sprawozdanie sprawozdanie(String krs, LocalDate okresDo) {
        Metadane metadane = new Metadane("JednostkaInna", "1", "porownawczy",
                LocalDate.of(2024, 1, 1), okresDo, LocalDate.of(2025, 3, 1),
                "Firma", "1234567890", krs, "sp. z o.o.", true);
        return new Sprawozdanie(metadane, null, null);
    }
}
