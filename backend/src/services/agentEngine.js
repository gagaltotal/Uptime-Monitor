const Agent = require('../models/Agent');
const AgentMetric = require('../models/AgentMetric');
const AgentIncident = require('../models/AgentIncident');
const notifier = require('./notifier');
const socket = require('./socket');
const { env } = require('../config/env');
const logger = require('../utils/logger');

const TICK_INTERVAL_MS = 10000;

// Resource thresholds that raise a warning incident when crossed. Kept
// intentionally simple (percentage based) so the same rule works across
// every Linux distro the agent runs on.
const THRESHOLD_PERCENT = 90;
const THRESHOLDS = [
  { field: 'cpuPercent', type: 'cpu', label: 'CPU' },
  { field: 'memoryPercent', type: 'memory', label: 'Memori' },
  { field: 'diskPercent', type: 'disk', label: 'Disk' },
];

let tickTimer = null;
const inProgress = new Set();

function start() {
  if (tickTimer) return;
  tickTimer = setInterval(() => {
    tick().catch((err) => logger.error('Agent engine tick failed', err));
  }, TICK_INTERVAL_MS);
  tick().catch((err) => logger.error('Agent engine initial tick failed', err));
  logger.info('Agent engine started');
}

function stop() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
}

// The notifier was written for monitors, so we hand it an agent-shaped
// object that satisfies the fields it reads (name, target label, channels).
// This lets agents reuse the exact same Discord/Slack/Telegram delivery
// without touching the notifier itself.
function notifierTarget(agent) {
  return {
    name: agent.name,
    type: 'agent',
    host: agent.hostname || agent.ipAddress || agent.name,
    notificationChannels: agent.notificationChannels,
  };
}

async function tick() {
  const threshold = new Date(Date.now() - env.AGENT_OFFLINE_THRESHOLD_SECONDS * 1000);
  const stale = await Agent.find({
    isActive: true,
    currentStatus: 'online',
    lastSeenAt: { $lt: threshold },
  })
    .select('_id')
    .lean();

  for (const { _id } of stale) {
    const key = _id.toString();
    if (inProgress.has(key)) continue;
    inProgress.add(key);
    markDisconnected(_id).finally(() => inProgress.delete(key));
  }
}

async function markDisconnected(agentId) {
  const agent = await Agent.findById(agentId);
  if (!agent || !agent.isActive) return;
  if (agent.currentStatus === 'disconnected') return;

  agent.currentStatus = 'disconnected';
  agent.consecutiveMissed += 1;
  await agent.save();

  const incident = await AgentIncident.create({
    agent: agent._id,
    status: 'ongoing',
    type: 'disconnect',
    severity: 'critical',
    cause: `Agent tidak melapor lebih dari ${env.AGENT_OFFLINE_THRESHOLD_SECONDS} detik.`,
    startedAt: new Date(),
    notifiedDown: true,
  });

  socket.emitAgentIncident(incident);
  socket.emitAgentUpdate(agent);
  notifier
    .notifyDown(notifierTarget(agent), incident)
    .catch((e) => logger.warn('notifyDown (agent) failed', e.message));
}

// Called by the ingestion route whenever an agent posts a report. Persists
// the metric sample, flips the agent back online (resolving any disconnect
// incident), and evaluates resource thresholds.
async function handleReport(agent, payload = {}) {
  const metrics = payload.metrics || {};

  agent.currentMetrics = {
    cpuPercent: metrics.cpuPercent,
    memoryPercent: metrics.memoryPercent,
    memoryUsedMb: metrics.memoryUsedMb,
    memoryTotalMb: metrics.memoryTotalMb,
    diskPercent: metrics.diskPercent,
    diskUsedGb: metrics.diskUsedGb,
    diskTotalGb: metrics.diskTotalGb,
    loadAverage: Array.isArray(metrics.loadAverage) ? metrics.loadAverage : undefined,
    uptimeSeconds: metrics.uptimeSeconds,
    processCount: metrics.processCount,
  };

  const services = payload.services || {};
  const failedServices = Array.isArray(services.failed) ? services.failed : [];
  const docker = normalizePlatform(services.docker);
  const kubernetes = normalizePlatform(services.kubernetes);
  const proxmox = normalizeProxmox(services.proxmox);
  const hasInitInfo = services.source && services.source !== 'none';

  // Simpan snapshot service/container/pod/guest terakhir. Snapshot lama
  // dipertahankan untuk platform yang tidak dikirim laporan ini (mis. agent
  // versi lama belum mengirim `docker`), sehingga dashboard tidak kehilangan
  // data yang sudah ada.
  if (hasInitInfo || docker || kubernetes || proxmox) {
    const previous = agent.currentServices || {};
    agent.currentServices = {
      source: hasInitInfo ? services.source : previous.source || 'none',
      checkedAt: new Date(),
      failed: hasInitInfo ? failedServices : previous.failed || [],
      docker: docker ?? previous.docker,
      kubernetes: kubernetes ?? previous.kubernetes,
      proxmox: proxmox ?? previous.proxmox,
    };
  }

  const wasDisconnected = agent.currentStatus !== 'online';
  agent.currentStatus = 'online';
  agent.consecutiveMissed = 0;
  agent.lastSeenAt = new Date();
  agent.lastReportedAt = new Date();
  await agent.save();

  const metric = await AgentMetric.create({
    agent: agent._id,
    status: 'online',
    cpuPercent: metrics.cpuPercent,
    memoryPercent: metrics.memoryPercent,
    memoryUsedMb: metrics.memoryUsedMb,
    memoryTotalMb: metrics.memoryTotalMb,
    diskPercent: metrics.diskPercent,
    diskUsedGb: metrics.diskUsedGb,
    diskTotalGb: metrics.diskTotalGb,
    loadAverage: Array.isArray(metrics.loadAverage) ? metrics.loadAverage : undefined,
    uptimeSeconds: metrics.uptimeSeconds,
    processCount: metrics.processCount,
    message: payload.message,
    recordedAt: new Date(),
  });

  socket.emitAgentHeartbeat(agent._id, metric);
  socket.emitAgentUpdate(agent);

  if (wasDisconnected) {
    await resolveIncident(agent, 'disconnect');
  }

  await evaluateThresholds(agent, metrics);
  if (hasInitInfo) {
    await evaluateServices(agent, failedServices);
  }
  await evaluatePlatform(agent, 'docker', docker, 'Docker');
  await evaluatePlatform(agent, 'kubernetes', kubernetes, 'Kubernetes');
  await evaluatePlatform(agent, 'proxmox', proxmox, 'Proxmox', 'guest');

  return metric;
}

// Normalisasi snapshot platform Docker/Kubernetes dari payload agent. `null`
// berarti platform tidak dilaporkan sama sekali (mis. agent versi lama atau
// pengecekan dimatikan), sehingga snapshot lama dibiarkan apa adanya.
function normalizePlatform(platform) {
  if (!platform || typeof platform !== 'object') return null;
  if (platform.available !== true) {
    // Platform terdeteksi tidak tersedia — simpan sebagai tidak tersedia.
    return { available: false, total: 0, running: 0, failed: [] };
  }
  return {
    available: true,
    total: Number(platform.total) || 0,
    running: Number(platform.running) || 0,
    failed: Array.isArray(platform.failed) ? platform.failed : [],
  };
}

function normalizeProxmox(proxmox) {
  const base = normalizePlatform(proxmox);
  if (!base) return null;
  return {
    ...base,
    kind: typeof proxmox.kind === 'string' ? proxmox.kind : '',
    reason: typeof proxmox.reason === 'string' ? proxmox.reason.slice(0, 400) : '',
  };
}

// Satu insiden per platform (docker/kubernetes/proxmox) yang dibuat saat ada
// komponen gagal dan otomatis resolve saat semuanya sehat. Konsisten dengan
// insiden `service` yang sudah ada.
const PLATFORM_LABELS = {
  docker: 'Kontainer Docker',
  kubernetes: 'Pod Kubernetes',
  proxmox: 'Guest Proxmox',
};

async function evaluatePlatform(agent, type, platform, label, unit = 'komponen') {
  if (!platform) return;

  const failed = Array.isArray(platform.failed) ? platform.failed : [];
  const ongoing = await AgentIncident.findOne({ agent: agent._id, type, status: 'ongoing' });

  if (!platform.available || failed.length === 0) {
    if (ongoing) await resolveIncident(agent, type);
    return;
  }

  const names = failed
    .slice(0, 10)
    .map((s) => `${s.name}${s.state ? ` (${s.state})` : ''}`)
    .join(', ');
  const more = failed.length > 10 ? `, +${failed.length - 10} lagi` : '';
  const cause = `${label} gagal (${failed.length} ${unit}): ${names}${more}`.slice(0, 500);

  if (!ongoing) {
    const incident = await AgentIncident.create({
      agent: agent._id,
      status: 'ongoing',
      type,
      severity: 'critical',
      cause,
      startedAt: new Date(),
      notifiedDown: true,
    });
    socket.emitAgentIncident(incident);
    notifier
      .notifyDown(notifierTarget(agent), incident)
      .catch((e) => logger.warn(`notifyDown (agent ${type}) failed`, e.message));
  } else if (ongoing.cause !== cause) {
    ongoing.cause = cause;
    await ongoing.save();
    socket.emitAgentIncident(ongoing);
  }
}

// Raises one "service" incident listing every failed unit. The incident is
// updated while the set of failures changes and resolved once all services
// are healthy again.
async function evaluateServices(agent, failedServices) {
  const ongoing = await AgentIncident.findOne({ agent: agent._id, type: 'service', status: 'ongoing' });

  if (failedServices.length === 0) {
    if (ongoing) await resolveIncident(agent, 'service');
    return;
  }

  const names = failedServices.map((s) => `${s.name}${s.state ? ` (${s.state})` : ''}`).join(', ');
  const cause = `Service gagal (${failedServices.length}): ${names}`.slice(0, 500);

  if (!ongoing) {
    const incident = await AgentIncident.create({
      agent: agent._id,
      status: 'ongoing',
      type: 'service',
      severity: 'critical',
      cause,
      startedAt: new Date(),
      notifiedDown: true,
    });
    socket.emitAgentIncident(incident);
    notifier
      .notifyDown(notifierTarget(agent), incident)
      .catch((e) => logger.warn('notifyDown (agent service) failed', e.message));
  } else if (ongoing.cause !== cause) {
    ongoing.cause = cause;
    await ongoing.save();
    socket.emitAgentIncident(ongoing);
  }
}

async function resolveIncident(agent, type) {
  const incident = await AgentIncident.findOne({ agent: agent._id, type, status: 'ongoing' });
  if (!incident) return;
  incident.status = 'resolved';
  incident.resolvedAt = new Date();
  incident.durationSeconds = Math.round((incident.resolvedAt - incident.startedAt) / 1000);
  incident.notifiedResolved = true;
  await incident.save();
  socket.emitAgentIncident(incident);
  notifier
    .notifyRecovery(notifierTarget(agent), incident)
    .catch((e) => logger.warn('notifyRecovery (agent) failed', e.message));
}

async function evaluateThresholds(agent, metrics) {
  for (const t of THRESHOLDS) {
    const value = metrics[t.field];
    if (typeof value !== 'number' || Number.isNaN(value)) continue;

    const ongoing = await AgentIncident.findOne({ agent: agent._id, type: t.type, status: 'ongoing' });

    if (value >= THRESHOLD_PERCENT && !ongoing) {
      const incident = await AgentIncident.create({
        agent: agent._id,
        status: 'ongoing',
        type: t.type,
        severity: 'warning',
        cause: `Penggunaan ${t.label} tinggi: ${value.toFixed(1)}% (ambang ${THRESHOLD_PERCENT}%).`,
        startedAt: new Date(),
        notifiedDown: true,
      });
      socket.emitAgentIncident(incident);
      notifier
        .notifyDown(notifierTarget(agent), incident)
        .catch((e) => logger.warn('notifyDown (agent threshold) failed', e.message));
    } else if (value < THRESHOLD_PERCENT && ongoing) {
      await resolveIncident(agent, t.type);
    }
  }
}

module.exports = { start, stop, handleReport };
