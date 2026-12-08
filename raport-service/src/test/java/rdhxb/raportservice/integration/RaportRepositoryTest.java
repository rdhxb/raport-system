package rdhxb.raportservice.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import rdhxb.common.base.ErrorCode;
import rdhxb.common.base.Source;
import rdhxb.raportservice.dto.RaportSourceDto;
import rdhxb.raportservice.entity.Raport;
import rdhxb.raportservice.entity.RaportSource;
import rdhxb.raportservice.model.GeneratedFrom;
import rdhxb.raportservice.model.RaportStatus;
import rdhxb.raportservice.model.SourceStatus;
import rdhxb.raportservice.repository.RaportRepository;
import rdhxb.raportservice.repository.RaportSourceRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;


@Testcontainers
@DataJpaTest
public class RaportRepositoryTest {

    // starts the container, could also use postgres.start()/stop()
    @Container
    // serviceConnection reads url, ports and login data
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"));

    @Test
    void postgresConnectionEstablished(){
        assertThat(postgres.isCreated()).isTrue();
        assertThat(postgres.isRunning()).isTrue();
    }

    // instance field
    @Autowired
    RaportRepository raportRepository;
    @Autowired
    RaportSourceRepository raportSourceRepository;
    // provided by @DataJpaTest - lets us flush/clear the persistence context
    @Autowired
    TestEntityManager entityManager;

    UUID krsRaportId;
    UUID nipRaportId;

    @BeforeEach
    void setUp(){
        // raport generated from KRS, still in progress (mixed source statuses)
        krsRaportId = UUID.randomUUID();
        Raport krsRaport = new Raport();
        krsRaport.setRequestId(krsRaportId);
        krsRaport.setKrsNumber("0000123456");
        krsRaport.setStatus(RaportStatus.IN_PROGRESS);
        krsRaport.setGeneratedFrom(GeneratedFrom.KRS);
        // Raport has an assigned id, so save() does merge and returns a managed copy - use it
        krsRaport = raportRepository.save(krsRaport);

        raportSourceRepository.saveAll(List.of(
                source(krsRaport, Source.KRS, SourceStatus.SUCCESS),
                source(krsRaport, Source.WL, SourceStatus.SUCCESS),
                source(krsRaport, Source.CRBR, SourceStatus.PENDING),
                source(krsRaport, Source.FINANCE, SourceStatus.FAILED),
                source(krsRaport, Source.CEIDG, SourceStatus.SKIPPED)
        ));

        // raport generated from NIP, already done (all sources finished)
        nipRaportId = UUID.randomUUID();
        Raport nipRaport = new Raport();
        nipRaport.setRequestId(nipRaportId);
        nipRaport.setNipNumber("1234567890");
        nipRaport.setStatus(RaportStatus.DONE);
        nipRaport.setGeneratedFrom(GeneratedFrom.NIP);
        nipRaport.setCompletedAt(Instant.now());
        nipRaport = raportRepository.save(nipRaport);

        raportSourceRepository.saveAll(List.of(
                source(nipRaport, Source.CEIDG, SourceStatus.SUCCESS),
                source(nipRaport, Source.WL, SourceStatus.SUCCESS),
                source(nipRaport, Source.KRS, SourceStatus.SKIPPED),
                source(nipRaport, Source.AI, SourceStatus.FAILED)
        ));
    }

    private RaportSource source(Raport raport, Source source, SourceStatus status) {
        RaportSource raportSource = new RaportSource();
        raportSource.setRaport(raport);
        raportSource.setSource(source);
        raportSource.setStatus(status);
        if (status == SourceStatus.FAILED) {
            raportSource.setErrorMessage("test error");
            raportSource.setErrorCode(ErrorCode.UNAVAILABLE);
        }
        if (status != SourceStatus.PENDING) {
            raportSource.setReceivedAt(Instant.now());
        }
        return raportSource;
    }

    /*
    Test repository for Raport and RaportSource with added methods
    This will be on a real database
     */
    @Test
    void shouldFindRaportSourceBasedOnRaportIdAndSourceStatus(){
        // krs raportId
        boolean sourcePending = raportSourceRepository.existsByRaportRequestIdAndStatus(krsRaportId, SourceStatus.PENDING);
        assertThat(sourcePending).isTrue();

        boolean sourceFailed = raportSourceRepository.existsByRaportRequestIdAndStatus(krsRaportId, SourceStatus.FAILED);
        assertThat(sourceFailed).isTrue();

        boolean sourceSuccess = raportSourceRepository.existsByRaportRequestIdAndStatus(krsRaportId, SourceStatus.SUCCESS);
        assertThat(sourceSuccess).isTrue();

        boolean sourceSkipped = raportSourceRepository.existsByRaportRequestIdAndStatus(krsRaportId, SourceStatus.SKIPPED);
        assertThat(sourceSkipped).isTrue();

        // raportId from nip
        boolean sourcePendingN = raportSourceRepository.existsByRaportRequestIdAndStatus(nipRaportId, SourceStatus.PENDING);
        assertThat(sourcePendingN).isFalse();

        boolean sourceFailedN = raportSourceRepository.existsByRaportRequestIdAndStatus(nipRaportId, SourceStatus.FAILED);
        assertThat(sourceFailedN).isTrue();

        boolean sourceSuccessN = raportSourceRepository.existsByRaportRequestIdAndStatus(nipRaportId, SourceStatus.SUCCESS);
        assertThat(sourceSuccessN).isTrue();

        boolean sourceSkippedN = raportSourceRepository.existsByRaportRequestIdAndStatus(nipRaportId, SourceStatus.SKIPPED);
        assertThat(sourceSkippedN).isTrue();
    }

    @Test
    void shouldFindByCreatedAtBeforeAndStatus(){
        // createdAt is set by @CreationTimestamp at persist time, so all sources were created "just now"
        Instant inFuture = Instant.now().plusSeconds(60);
        Instant inPast = Instant.now().minusSeconds(60);

        // only CRBR from the KRS raport is PENDING
        List<RaportSource> pendingSources = raportSourceRepository.findAllByCreatedAtBeforeAndStatus(inFuture, SourceStatus.PENDING);
        assertThat(pendingSources).hasSize(1);
        assertThat(pendingSources.getFirst().getSource()).isEqualTo(Source.CRBR);
        assertThat(pendingSources.getFirst().getRaport().getRequestId()).isEqualTo(krsRaportId);

        // FAILED sources from both raports (KRS: FINANCE, NIP: AI)
        List<RaportSource> failedSources = raportSourceRepository.findAllByCreatedAtBeforeAndStatus(inFuture, SourceStatus.FAILED);
        assertThat(failedSources)
                .extracting(RaportSource::getSource)
                .containsExactlyInAnyOrder(Source.FINANCE, Source.AI);

        // nothing was created before the cutoff in the past - pending source is not timed out yet
        List<RaportSource> timedOutSources = raportSourceRepository.findAllByCreatedAtBeforeAndStatus(inPast, SourceStatus.PENDING);
        assertThat(timedOutSources).isEmpty();
    }

    @Test
    void shouldFindRaportSourceByRaportIdAndSource(){
        // existing source
        Optional<RaportSource> krsSource = raportSourceRepository.findByRaportRequestIdAndSource(krsRaportId, Source.KRS);
        assertThat(krsSource).isPresent();
        assertThat(krsSource.get().getStatus()).isEqualTo(SourceStatus.SUCCESS);
        assertThat(krsSource.get().getRaport().getRequestId()).isEqualTo(krsRaportId);

        // same source type, other raport - must not mix raports
        Optional<RaportSource> nipKrsSource = raportSourceRepository.findByRaportRequestIdAndSource(nipRaportId, Source.KRS);
        assertThat(nipKrsSource).isPresent();
        assertThat(nipKrsSource.get().getStatus()).isEqualTo(SourceStatus.SKIPPED);

        // source that was never created for this raport
        Optional<RaportSource> sudopSource = raportSourceRepository.findByRaportRequestIdAndSource(krsRaportId, Source.SUDOP);
        assertThat(sudopSource).isEmpty();
    }

    @Test
    void shouldMapAllRaportSourcesToDto(){
        Raport krsRaport = raportRepository.findById(krsRaportId).orElseThrow();
        RaportSource krsSource = raportSourceRepository.findByRaportRequestIdAndSource(krsRaportId, Source.KRS).orElseThrow();
        krsSource.setPayload("{\"name\":\"Test sp. z o.o.\"}");
        raportSourceRepository.saveAndFlush(krsSource);
        // clear the persistence context so the DTO is read from the database, not from cache
        entityManager.clear();

        List<RaportSourceDto> dtos = raportSourceRepository.findAllByRaport(krsRaport);

        // only sources of the KRS raport, none from the NIP raport
        assertThat(dtos)
                .extracting(RaportSourceDto::source)
                .containsExactlyInAnyOrder(Source.KRS, Source.WL, Source.CRBR, Source.FINANCE, Source.CEIDG);

        RaportSourceDto failed = dtos.stream().filter(dto -> dto.source() == Source.FINANCE).findFirst().orElseThrow();
        assertThat(failed.status()).isEqualTo(SourceStatus.FAILED);
        assertThat(failed.errorMessage()).isEqualTo("test error");
        assertThat(failed.errorCode()).isEqualTo(ErrorCode.UNAVAILABLE);

        // jsonb normalizes the JSON (e.g. adds spaces), so don't compare the payload as an exact string
        RaportSourceDto withPayload = dtos.stream().filter(dto -> dto.source() == Source.KRS).findFirst().orElseThrow();
        assertThat(withPayload.payload()).contains("\"name\"").contains("Test sp. z o.o.");
    }

    @Test
    void shouldNotAllowDuplicateSourceForSameRaport(){
        Raport krsRaport = raportRepository.findById(krsRaportId).orElseThrow();

        // KRS source already exists for this raport (see setUp)
        // saveAndFlush is needed - plain save would not hit the database, so no exception
        assertThatThrownBy(() -> raportSourceRepository.saveAndFlush(source(krsRaport, Source.KRS, SourceStatus.PENDING)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }



}
