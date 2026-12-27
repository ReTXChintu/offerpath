import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import { type Prisma, parseTimestamp, stripNul } from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { type JsonDoc, SyncService } from '../../sync/application/sync.service.js';

/** A scan in the list: no jobs, no pack. */
export interface CompanyScanSummary {
  id: string;
  company: string;
  url: string;
  system: string;
  status: string;
  jobsFound: number;
  fitCount: number;
  chosenIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** The full scan, as the desktop wrote it. */
export interface CompanyScanView extends CompanyScanSummary {
  filters: unknown;
  outsideLocations: number;
  jobs: unknown[];
  resumeIds: string[];
  pack: unknown;
  error: string | null;
}

/** The columns of a row, read from a synced document; null when it isn't a scan. */
export function rowFromDoc(
  doc: JsonDoc,
): Omit<Prisma.CompanyScanUncheckedCreateInput, 'userId'> | null {
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const int = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0;
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const id = str(doc.id);
  const url = str(doc.url);
  const system = str(doc.system);
  const status = str(doc.status);
  if (!id || !url || !system || !status) return null;
  const jobs = Array.isArray(doc.jobs)
    ? doc.jobs.filter((j): j is JsonDoc => !!j && typeof j === 'object' && !Array.isArray(j))
    : [];
  const pack =
    doc.pack && typeof doc.pack === 'object' && !Array.isArray(doc.pack)
      ? (doc.pack as JsonDoc)
      : null;
  const resumeIds =
    pack && Array.isArray(pack.resumes)
      ? pack.resumes
          .map((r) => (r && typeof r === 'object' ? str((r as JsonDoc).resumeId) : null))
          .filter((r): r is string => !!r)
      : [];
  const filters =
    doc.filters && typeof doc.filters === 'object' && !Array.isArray(doc.filters)
      ? (doc.filters as JsonDoc)
      : {};
  const createdAt = parseTimestamp(doc.createdAt) ?? new Date();
  return {
    id,
    company: str(doc.company) ?? '',
    url,
    system,
    status,
    filters: stripNul(filters) as Prisma.InputJsonObject,
    jobsFound: int(doc.jobsFound),
    outsideLocations: int(doc.outsideLocations),
    fitCount: jobs.filter((j) => j.verdict === 'FIT').length,
    jobs: stripNul(jobs) as Prisma.InputJsonArray,
    chosenIds: strings(doc.chosenIds),
    resumeIds,
    ...(pack ? { pack: stripNul(pack) as Prisma.InputJsonObject } : {}),
    error: str(doc.error),
    createdAt,
    updatedAt: parseTimestamp(doc.updatedAt) ?? createdAt,
  };
}

/**
 * Company scans for the web and the phone (docs/company-scan.md).
 *
 * The desktop runs every scan and syncs it as a `company_scans` document;
 * this keeps the `company_scans` table in step with those documents and
 * reads it, scoped to the user. It never starts a scan and never applies:
 * changes go to the desktop through the `/desktop/request` relay.
 */
@Injectable()
export class CompanyScansService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CompanyScansService.name);
  private unsubscribe?: () => void;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.sync.onChange((userId, collection, id) => {
      if (collection !== 'company_scans') return;
      void this.project(userId, id).catch((e: unknown) =>
        this.logger.warn(`could not project company scan ${id}: ${String(e)}`),
      );
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  /** Bring one scan's row in step with its synced document (gone: deleted). */
  async project(userId: string, id: string): Promise<void> {
    const doc = await this.sync.fetchOne(userId, 'company_scans', id);
    const row = doc ? rowFromDoc({ ...doc, id }) : null;
    if (!row) {
      await this.prisma.companyScan.deleteMany({ where: { userId, id } });
      return;
    }
    const { id: _id, ...data } = row;
    await this.prisma.companyScan.upsert({
      where: { userId_id: { userId, id } },
      create: { ...row, userId },
      update: data,
    });
  }

  async list(userId: string): Promise<CompanyScanSummary[]> {
    return this.prisma.companyScan.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        company: true,
        url: true,
        system: true,
        status: true,
        jobsFound: true,
        fitCount: true,
        chosenIds: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async get(userId: string, id: string): Promise<CompanyScanView> {
    const row = await this.prisma.companyScan.findUnique({
      where: { userId_id: { userId, id } },
    });
    if (!row) throw Problems.notFound('Company scan');
    const { userId: _owner, ...view } = row;
    return { ...view, jobs: Array.isArray(view.jobs) ? view.jobs : [] };
  }
}
