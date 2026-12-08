package rdhxb.raportservice.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import rdhxb.common.base.ErrorCode;
import rdhxb.common.base.Source;
import rdhxb.raportservice.entity.Raport;
import rdhxb.raportservice.entity.RaportSource;
import rdhxb.raportservice.model.SourceStatus;
import rdhxb.raportservice.repository.RaportSourceRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class SchedulePendingSourceRaportTest {

    @Mock
    RaportSourceRepository raportSourceRepository;
    @Mock
    RaportService raportService;

    @InjectMocks
    SchedulePendingSourceRaport scheduleService;

    @Test
    void handlePendingRaportSource_shouldDoNothingWhenNoPendingSourcesTimedOut(){

        // given
        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of());

        // when
        scheduleService.handlePendingRaportSource();

        // then
        verifyNoInteractions(raportService);
    }

    @Test
    void handlePendingRaportSource_shouldMarkNonSudopSourceFailedAndCheckRaport(){

        // given
        UUID requestId = UUID.randomUUID();

        Raport raport = new Raport();
        raport.setRequestId(requestId);

        RaportSource krsSource = new RaportSource();
        krsSource.setSource(Source.KRS);
        krsSource.setStatus(SourceStatus.PENDING);
        krsSource.setRaport(raport);

        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of(krsSource));

        // when
        scheduleService.handlePendingRaportSource();

        // then
        // KRS source marked as FAILED with timeout message
        assertEquals(SourceStatus.FAILED, krsSource.getStatus());
        assertEquals("Timeout set status FAILED", krsSource.getErrorMessage());
        assertEquals(ErrorCode.TIMEOUT, krsSource.getErrorCode());

        // raport checked for completion once
        verify(raportService, times(1)).markDoneIfComplete(requestId);
        verifyNoMoreInteractions(raportService);
    }

    @Test
    void handlePendingRaportSource_shouldSkipSudopSource(){

        // given
        UUID requestId = UUID.randomUUID();

        Raport raport = new Raport();
        raport.setRequestId(requestId);

        RaportSource sudopSource = new RaportSource();
        sudopSource.setSource(Source.SUDOP);
        sudopSource.setStatus(SourceStatus.PENDING);
        sudopSource.setRaport(raport);

        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of(sudopSource));

        // when
        scheduleService.handlePendingRaportSource();

        // then
        // SUDOP source untouched
        assertEquals(SourceStatus.PENDING, sudopSource.getStatus());
        assertNull(sudopSource.getErrorMessage());
        assertNull(sudopSource.getErrorCode());

        // raport not checked
        verify(raportService, never()).markDoneIfComplete(any());
    }

    @Test
    void handlePendingRaportSource_shouldCheckRaportOnceWhenManySourcesFromSameRaport(){

        // given
        UUID requestId = UUID.randomUUID();

        Raport raport = new Raport();
        raport.setRequestId(requestId);

        RaportSource krsSource = new RaportSource();
        krsSource.setSource(Source.KRS);
        krsSource.setStatus(SourceStatus.PENDING);
        krsSource.setRaport(raport);

        RaportSource crbrSource = new RaportSource();
        crbrSource.setSource(Source.CRBR);
        crbrSource.setStatus(SourceStatus.PENDING);
        crbrSource.setRaport(raport);

        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of(krsSource, crbrSource));

        // when
        scheduleService.handlePendingRaportSource();

        // then
        // both sources marked as FAILED
        assertEquals(SourceStatus.FAILED, krsSource.getStatus());
        assertEquals(SourceStatus.FAILED, crbrSource.getStatus());

        // same raport checked only once
        verify(raportService, times(1)).markDoneIfComplete(requestId);
        verifyNoMoreInteractions(raportService);
    }

    @Test
    void handlePendingRaportSource_shouldCheckEachRaportWhenSourcesFromDifferentRaports(){

        // given
        UUID requestId1 = UUID.randomUUID();
        UUID requestId2 = UUID.randomUUID();

        Raport raport1 = new Raport();
        raport1.setRequestId(requestId1);

        Raport raport2 = new Raport();
        raport2.setRequestId(requestId2);

        RaportSource krsSource = new RaportSource();
        krsSource.setSource(Source.KRS);
        krsSource.setStatus(SourceStatus.PENDING);
        krsSource.setRaport(raport1);

        RaportSource wlSource = new RaportSource();
        wlSource.setSource(Source.WL);
        wlSource.setStatus(SourceStatus.PENDING);
        wlSource.setRaport(raport2);

        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of(krsSource, wlSource));

        // when
        scheduleService.handlePendingRaportSource();

        // then
        // both sources marked as FAILED
        assertEquals(SourceStatus.FAILED, krsSource.getStatus());
        assertEquals(SourceStatus.FAILED, wlSource.getStatus());

        // each raport checked once
        verify(raportService, times(1)).markDoneIfComplete(requestId1);
        verify(raportService, times(1)).markDoneIfComplete(requestId2);
        verifyNoMoreInteractions(raportService);
    }

    @Test
    void handlePendingRaportSource_shouldQueryRepositoryWithTimeoutThreshold(){

        // given
        long timeoutSeconds = 300;
        ReflectionTestUtils.setField(scheduleService, "pendingTimeoutSeconds", timeoutSeconds);
        when(raportSourceRepository.findAllByCreatedAtBeforeAndStatus(any(), eq(SourceStatus.PENDING))).thenReturn(List.of());

        // when
        Instant before = Instant.now();
        scheduleService.handlePendingRaportSource();
        Instant after = Instant.now();

        // then
        // threshold = now - timeout
        ArgumentCaptor<Instant> instantCaptor = ArgumentCaptor.forClass(Instant.class);
        verify(raportSourceRepository).findAllByCreatedAtBeforeAndStatus(instantCaptor.capture(), eq(SourceStatus.PENDING));
        Instant threshold = instantCaptor.getValue();

        assertFalse(threshold.isBefore(before.minusSeconds(timeoutSeconds)));
        assertFalse(threshold.isAfter(after.minusSeconds(timeoutSeconds)));
    }
}
