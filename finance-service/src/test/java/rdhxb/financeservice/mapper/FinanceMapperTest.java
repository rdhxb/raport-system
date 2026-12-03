package rdhxb.financeservice.mapper;

import org.junit.jupiter.api.Test;
import rdhxb.common.finance.FinanceData;
import rdhxb.common.finance.FinanceTable;
import rdhxb.common.finance.FinanceTable.FinanceRow;
import rdhxb.common.finance.Pozycja;
import rdhxb.common.finance.Sekcja;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

public class FinanceMapperTest {

    FinanceMapper mapper = new FinanceMapper();

    @Test
    void shouldBuildTableWithYearOverYearChange() {
        FinanceData fd = financeData(2024, LocalDate.of(2025, 3, 1), pozycja("A", "150", "100"));

        FinanceTable table = mapper.toFinanceTable(List.of(fd));
        FinanceRow row = table.rows().getFirst();

        assertThat(table.lata()).containsExactly(2024, 2023);
        assertThat(row.wartosci().get(2024)).isEqualByComparingTo("150");
        assertThat(row.wartosci().get(2023)).isEqualByComparingTo("100");
        assertThat(row.zmiana().get(2024)).isEqualByComparingTo("50");
        assertThat(row.isPositive().get(2024)).isTrue();
    }

    @Test
    void shouldMarkDecreaseAsNotPositive() {
        FinanceData fd = financeData(2024, LocalDate.of(2025, 3, 1), pozycja("A", "80", "100"));

        FinanceRow row = mapper.toFinanceTable(List.of(fd)).rows().getFirst();

        assertThat(row.zmiana().get(2024)).isEqualByComparingTo("20");
        assertThat(row.isPositive().get(2024)).isFalse();
    }

    @Test
    void shouldSkipChangeWhenPreviousIsZero() {
        FinanceData fd = financeData(2024, LocalDate.of(2025, 3, 1), pozycja("A", "150", "0"));

        FinanceRow row = mapper.toFinanceTable(List.of(fd)).rows().getFirst();

        assertThat(row.zmiana()).isEmpty();
        assertThat(row.isPositive()).isEmpty();
    }

    @Test
    void shouldDropRowsWithZeroInAllYears() {
        FinanceData fd = financeData(2024, LocalDate.of(2025, 3, 1),
                pozycja("A", "150", "100"),
                pozycja("B", "0", "0"));

        FinanceTable table = mapper.toFinanceTable(List.of(fd));

        assertThat(table.rows()).extracting(FinanceRow::symbol).containsExactly("A");
    }

    @Test
    void shouldOverrideOlderYearWithNewerStatement() {
        FinanceData fd2023 = financeData(2023, LocalDate.of(2024, 3, 1), pozycja("A", "100", "90"));
        FinanceData fd2024 = financeData(2024, LocalDate.of(2025, 3, 1), pozycja("A", "150", "110"));

        FinanceTable table = mapper.toFinanceTable(List.of(fd2024, fd2023));
        FinanceRow row = table.rows().getFirst();

        assertThat(table.lata()).containsExactly(2024, 2023, 2022);
        assertThat(row.wartosci().get(2023)).isEqualByComparingTo("110");
        assertThat(table.wgraneSprawozdania()).extracting(FinanceTable.WgraneSprawozdanie::rok)
                .containsExactly(2023, 2024);
    }

    @Test
    void shouldPreferCorrectionWithLaterPreparationDate() {
        FinanceData original = financeData(2024, LocalDate.of(2025, 3, 1), pozycja("A", "150", "100"));
        FinanceData correction = financeData(2024, LocalDate.of(2025, 6, 1), pozycja("A", "170", "100"));

        FinanceRow row = mapper.toFinanceTable(List.of(correction, original)).rows().getFirst();

        assertThat(row.wartosci().get(2024)).isEqualByComparingTo("170");
    }

    private FinanceData financeData(int year, LocalDate dataSporzadzenia, Pozycja... pozycje) {
        return new FinanceData(LocalDate.of(year, 1, 1), LocalDate.of(year, 12, 31), dataSporzadzenia,
                "Firma", "0000123456", "1234567890", true, List.of(pozycje));
    }

    private Pozycja pozycja(String symbol, String biezacy, String poprzedni) {
        return new Pozycja("Pozycja " + symbol, new BigDecimal(biezacy), new BigDecimal(poprzedni), symbol, Sekcja.AKTYWA);
    }
}
