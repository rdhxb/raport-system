package rdhxb.raportservice.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import rdhxb.common.base.Source;
import rdhxb.raportservice.dto.RaportSourceDto;
import rdhxb.raportservice.entity.Raport;
import rdhxb.raportservice.entity.RaportSource;
import rdhxb.raportservice.model.SourceStatus;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RaportSourceRepository extends JpaRepository<RaportSource, UUID> {
    Optional<RaportSource> findByRaportRequestIdAndSource(UUID requestId, Source source);

    boolean existsByRaportRequestIdAndStatus(UUID requestId, SourceStatus sourceStatus);

    List<RaportSourceDto> findAllByRaport(Raport raport);


    List<RaportSource> findAllByCreatedAtBeforeAndStatus(Instant createdAtBefore, SourceStatus status);

    boolean existsByRaportRequestIdAndStatusAndSourceIsNot(UUID requestId, SourceStatus sourceStatus, Source source);
}
