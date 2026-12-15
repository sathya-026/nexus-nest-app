// src/health/health-cron.service.ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
// If you injected Keyv directly instead of @nestjs/cache-manager:
// import Keyv from 'keyv';

interface HealthCheckResult {
  service: string;
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

@Injectable()
export class HealthCronService {
  private readonly logger = new Logger(HealthCronService.name);
  private readonly agentHealthUrl = process.env.AGENT_CORE_URL ? `${process.env.AGENT_CORE_URL}/api/health` : 'http://localhost:8000/api/health';

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,

    // Swap CACHE_MANAGER with your custom token if you registered Keyv manually
    @Inject(CACHE_MANAGER)
    private readonly cacheManager: Cache,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async runHealthChecks(): Promise<void> {
    const checks = await Promise.all([
      this.measure('postgres', () => this.checkPostgres()),
      this.measure('redis', () => this.checkRedis()),
      this.measure('agent-backend', () => this.checkAgentBackend()),
    ]);

    const failures = checks.filter((c) => c.status === 'down');

    if (failures.length > 0) {
      this.logger.error(
        `Health check failed for: ${failures.map((f) => f.service).join(', ')}`,
        JSON.stringify(failures),
      );
      // Optional: trigger Slack/PagerDuty/email alert here
    } else {
      this.logger.log(
        `All systems healthy: ${checks
          .map((c) => `${c.service} (${c.latencyMs}ms)`)
          .join(' | ')}`,
      );
    }
  }

  private async checkPostgres(): Promise<void> {
    if (!this.dataSource.isInitialized) {
      throw new Error('TypeORM DataSource is not initialized');
    }
    await this.dataSource.query('SELECT 1');
  }

  private async checkRedis(): Promise<void> {
    const key = 'health:ping';
    const value = Date.now().toString();

    await this.cacheManager.set(key, value, 5000);
    const result = await this.cacheManager.get<string>(key);

    if (result !== value) {
      throw new Error('Redis read/write verification failed');
    }
  }

  private async checkAgentBackend(): Promise<void> {
    const response = await fetch(this.agentHealthUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
  }

  private async measure(
    service: string,
    fn: () => Promise<void>,
  ): Promise<HealthCheckResult> {
    const start = performance.now();
    try {
      await fn();
      return {
        service,
        status: 'up',
        latencyMs: Math.round(performance.now() - start),
      };
    } catch (err) {
      return {
        service,
        status: 'down',
        latencyMs: Math.round(performance.now() - start),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}