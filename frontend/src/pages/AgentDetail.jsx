import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import DeleteRoundedIcon from '@mui/icons-material/DeleteRounded';
import VpnKeyRoundedIcon from '@mui/icons-material/VpnKeyRounded';
import { useNavigate, useParams } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import { LineChart } from '@mui/x-charts/LineChart';
import api from '../api/axios';
import { useSocketEvent } from '../hooks/useSocket';
import { StatusBadge } from '../components/monitors/StatusPieces';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { useLanguage } from '../context/LanguageContext.jsx';
import { AgentFormDialog, TokenDialog } from './Agents';

const RANGES = [
  { value: '24h', label: '24 Jam' },
  { value: '7d', label: '7 Hari' },
  { value: '30d', label: '30 Hari' },
];

const LOG_LEVELS = [
  { value: '', label: 'Semua level' },
  { value: 'debug', label: 'Debug' },
  { value: 'info', label: 'Info' },
  { value: 'warn', label: 'Warning' },
  { value: 'error', label: 'Error' },
];

// Jumlah log per halaman agar daftar tidak memanjang ke bawah.
const LOG_PAGE_SIZE = 10;

// Jumlah insiden per halaman pada daftar insiden detail agent.
const INCIDENT_PAGE_SIZE = 10;

const LEVEL_COLOR = {
  debug: 'text.secondary',
  info: 'info.main',
  warn: 'warning.main',
  error: 'error.main',
};

function agentStatus(agent) {
  if (!agent.isActive) return 'paused';
  return agent.currentStatus === 'online' ? 'up' : 'down';
}

function targetLabel(agent) {
  return agent.hostname || agent.ipAddress || agent.distro || '—';
}

function formatUptime(seconds, t) {
  if (!seconds || seconds < 0) return '—';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return t('{d}h {h}j', { d: days, h: hours });
  if (hours > 0) return t('{h}j {m}m', { h: hours, m: minutes });
  return t('{m}m', { m: minutes });
}

function formatPercent(value) {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toFixed(1)}%`;
}

function formatNumber(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  return Number(value).toFixed(digits);
}

function formatStorageGb(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(1)} GB`;
}

function formatStorageLabel(device, t) {
  const name = String(device?.name || '').trim().replace(/^\/dev\//, '');
  const size = String(device?.size || '').trim();
  const type = String(device?.type || '').trim().toLowerCase();

  const storageType =
    type === 'ssd' || type === 'nvme' || type === 'disk'
      ? 'SSD'
      : type === 'rom'
        ? 'ROM'
        : type === 'raid'
          ? 'RAID'
          : type === 'part'
            ? t('Partisi')
            : 'HDD';

  const nameLabel = name
    ? name.toLowerCase().includes('nvme')
      ? 'NVMe'
      : name.toLowerCase().includes('sd') || name.toLowerCase().includes('vd') || name.toLowerCase().includes('hd')
        ? ''
        : name
    : '';

  const pieces = [storageType, nameLabel, size].filter(Boolean);
  return pieces.length ? pieces.join(' ') : t('Storage');
}

function StatCard({ label, value, color }) {
  const { t } = useLanguage();
  return (
    <Paper variant="outlined" sx={{ px: 2.5, py: 2, flex: '1 1 180px', minWidth: 160 }}>
      <Typography variant="caption" color="text.secondary">
        {t(label)}
      </Typography>
      <Typography
        sx={{
          fontFamily: (theme) => theme.typography.fontFamilyMono,
          fontSize: '1.5rem',
          fontWeight: 700,
          color: color || 'text.primary',
        }}
      >
        {value}
      </Typography>
    </Paper>
  );
}

function MetricChart({ title, metrics, field, unit, color }) {
  const { t, locale } = useLanguage();
  const seriesLabel = t(title);
  const data = metrics.map((m) => new Date(m.recordedAt));
  const values = metrics.map((m) => (m[field] === null || m[field] === undefined ? null : m[field]));

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        {seriesLabel}
      </Typography>
      {metrics.length === 0 ? (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 220 }}>
          <Typography color="text.secondary">{t('Belum ada data pada rentang waktu ini.')}</Typography>
        </Box>
      ) : (
        <LineChart
          height={220}
          xAxis={[
            {
              data,
              scaleType: 'time',
              valueFormatter: (v) => new Date(v).toLocaleString(locale),
            },
          ]}
          yAxis={[{ valueFormatter: (v) => `${v}${unit}` }]}
          series={[
            {
              data: values,
              label: seriesLabel,
              color,
              area: true,
              showMark: false,
              curve: 'monotoneX',
              valueFormatter: (v) => (v === null ? '—' : `${Number(v).toFixed(1)}${unit}`),
            },
          ]}
          grid={{ horizontal: true }}
          margin={{ left: 55, right: 20, top: 20, bottom: 30 }}
          sx={{
            '& .MuiChartsAxis-line': { stroke: (theme) => theme.palette.divider },
            '& .MuiChartsAxis-tick': { stroke: (theme) => theme.palette.divider },
            '& .MuiChartsAxis-tickLabel': { fill: (theme) => theme.palette.text.secondary },
            '& .MuiChartsGrid-line': {
              stroke: (theme) => theme.palette.divider,
              strokeDasharray: '3 4',
            },
            '& .MuiAreaElement-root': { fillOpacity: 0.12 },
          }}
        />
      )}
    </Paper>
  );
}

function LogPagination({ page, totalPages, total, pageSize, onChange, itemLabel = 'log' }) {
  const { t } = useLanguage();
  const pageNumbers = useMemo(() => {
    const windowSize = 5;
    const end = Math.min(totalPages, Math.max(page + Math.floor(windowSize / 2), windowSize));
    const start = Math.max(1, end - windowSize + 1);
    const pages = [];
    for (let p = start; p <= Math.min(end, totalPages); p += 1) pages.push(p);
    return pages;
  }, [page, totalPages]);

  if (total === 0) return null;

  const hasMultiplePages = totalPages > 1;
  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <Stack spacing={1.5} sx={{ mb: 2 }}>
      <Typography variant="caption" color="text.secondary" textAlign="center">
        {t('Menampilkan {a}–{b} dari {total} {label}', {
          a: firstItem,
          b: lastItem,
          total,
          label: t(itemLabel),
        })}
      </Typography>
      {hasMultiplePages && (
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          justifyContent="center"
          sx={{ flexWrap: 'wrap', gap: 1 }}
        >
          <Button
            size="small"
            variant="outlined"
            disabled={page <= 1}
            onClick={() => onChange(Math.max(1, page - 1))}
            sx={{ flex: { xs: '1 1 40%', sm: '0 0 auto' } }}
          >
            {t('Sebelumnya')}
          </Button>

          <Box sx={{ display: { xs: 'none', sm: 'flex' }, gap: 0.5 }}>
            {pageNumbers.map((p) => (
              <Button
                key={p}
                size="small"
                variant={p === page ? 'contained' : 'text'}
                onClick={() => onChange(p)}
                sx={{ minWidth: 40 }}
              >
                {p}
              </Button>
            ))}
          </Box>

          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: { xs: 'block', sm: 'none' }, px: 0.5 }}
          >
            {page} / {totalPages}
          </Typography>

          <Button
            size="small"
            variant="outlined"
            disabled={page >= totalPages}
            onClick={() => onChange(Math.min(totalPages, page + 1))}
            sx={{ flex: { xs: '1 1 40%', sm: '0 0 auto' } }}
          >
            {t('Berikutnya')}
          </Button>
        </Stack>
      )}
    </Stack>
  );
}

function IncidentRow({ incident }) {
  const { t, locale } = useLanguage();
  const start = new Date(incident.startedAt);
  let durationLabel = t('Sedang berlangsung');
  if (incident.durationSeconds) {
    if (incident.durationSeconds >= 3600) {
      durationLabel = t('{n} jam', { n: (incident.durationSeconds / 3600).toFixed(1) });
    } else {
      durationLabel = t('{n} menit', { n: Math.max(1, Math.round(incident.durationSeconds / 60)) });
    }
  }

  const typeLabel = t(
    {
      disconnect: 'Terputus',
      cpu: 'CPU Tinggi',
      memory: 'Memori Tinggi',
      disk: 'Disk Penuh',
      load: 'Load Tinggi',
      service: 'Service Gagal',
      docker: 'Kontainer Docker',
      kubernetes: 'Pod Kubernetes',
      proxmox: 'Guest Proxmox',
      reported: 'Dilaporkan Agent',
    }[incident.type] || incident.type
  );

  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
        borderBottom: (theme) => `1px solid ${theme.palette.surface.line}`,
        '&:last-of-type': { borderBottom: 'none' },
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
        <Chip
          size="small"
          label={incident.status === 'ongoing' ? t('BERLANGSUNG') : t('SELESAI')}
          color={incident.status === 'ongoing' ? 'error' : 'default'}
          sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, fontSize: '0.65rem' }}
        />
        <Chip
          size="small"
          variant="outlined"
          label={typeLabel}
          color={incident.severity === 'critical' ? 'error' : 'warning'}
          sx={{ fontSize: '0.65rem' }}
        />
      </Stack>
      <Typography variant="body2">{incident.cause || typeLabel}</Typography>
      <Typography variant="caption" color="text.secondary">
        {start.toLocaleString(locale)} · {t('Durasi:')} {durationLabel}
      </Typography>
    </Box>
  );
}

// Satu blok status untuk platform container/virtualisasi (Docker, Kubernetes,
// Proxmox). Menampilkan "tidak tersedia" bila tooling platform tidak ada atau
// tidak bisa dibaca, "normal" bila komponen sudah berjalan, dan daftar
// komponen gagal lengkap dengan state-nya.
function PlatformSection({ title, subtitle, platform }) {
  const { t, locale } = useLanguage();
  const checkedLabel = platform?.checkedAt
    ? t('Dicek {time}', { time: new Date(platform.checkedAt).toLocaleString(locale) })
    : null;

  if (!platform || platform.available !== true) {
    return (
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{ px: 2.5, py: 1.75, borderBottom: (theme) => `1px solid ${theme.palette.surface.line}` }}
      >
        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'text.disabled' }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" fontWeight={600}>
            {t(title)}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {subtitle ? `${t(subtitle)} · ` : ''}{t('Tidak terdeteksi / tidak dapat diakses.')}
          </Typography>
        </Box>
      </Stack>
    );
  }

  const failed = platform.failed || [];
  const healthy = failed.length === 0;
  const runningLabel =
    platform.total != null && platform.total > 0
      ? t('({running}/{total} berjalan)', { running: platform.running, total: platform.total })
      : '';

  return (
    <>
      <Stack
        direction="row"
        spacing={1.5}
        alignItems="center"
        sx={{ px: 2.5, py: 1.75, borderBottom: (theme) => `1px solid ${theme.palette.surface.line}` }}
      >
        <Box
          sx={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            bgcolor: healthy ? 'status.up' : 'status.down',
            flexShrink: 0,
          }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" fontWeight={600}>
            {t(title)}
            {runningLabel}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {subtitle ? `${t(subtitle)} · ` : ''}
            {healthy
              ? t('Semua komponen berjalan normal ({total} terpantau).', {
                  total: platform.total || 0,
                })
              : t('{n} komponen bermasalah.', { n: failed.length })}
          </Typography>
        </Box>
        {checkedLabel && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', whiteSpace: 'nowrap' }}>
            {checkedLabel}
          </Typography>
        )}
      </Stack>
      {platform.reason && (
        <Typography
          variant="caption"
          color="warning.main"
          sx={{ display: 'block', px: 2.5, pb: 1.25, wordBreak: 'break-word' }}
        >
          {t(platform.reason)}
        </Typography>
      )}
      {failed.map((item) => (
        <Stack
          key={`${title}-${item.name}`}
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          sx={{
            px: 2.5,
            py: 1.25,
            borderBottom: (theme) => `1px solid ${theme.palette.surface.line}`,
            '&:last-of-type': { borderBottom: 'none' },
          }}
        >
          <Typography
            variant="body2"
            fontWeight={600}
            sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, wordBreak: 'break-all' }}
          >
            {item.name}
          </Typography>
          <Chip
            size="small"
            label={item.state || 'failed'}
            color="error"
            variant="outlined"
            sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, fontSize: '0.65rem' }}
          />
          {item.description && (
            <Typography variant="caption" color="text.secondary">
              {item.description}
            </Typography>
          )}
        </Stack>
      ))}
    </>
  );
}

export default function AgentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const { t, locale } = useLanguage();

  const [agent, setAgent] = useState(null);
  const [summary, setSummary] = useState(null);
  const [stats, setStats] = useState(null);
  const [metrics, setMetrics] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [incidentTotal, setIncidentTotal] = useState(0);
  const [incidentPage, setIncidentPage] = useState(1);
  const [logs, setLogs] = useState([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [logLevel, setLogLevel] = useState('');
  const [range, setRange] = useState('24h');
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [issuedToken, setIssuedToken] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const incidentSectionRef = useRef(null);
  const incidentPageInitialized = useRef(false);
  const incidentPageRef = useRef(incidentPage);
  const incidentIdsRef = useRef(new Set());
  const logSectionRef = useRef(null);
  const logPageInitialized = useRef(false);
  const logPageRef = useRef(logPage);
  const logLevelRef = useRef(logLevel);

  useEffect(() => {
    logPageRef.current = logPage;
    logLevelRef.current = logLevel;
  }, [logPage, logLevel]);

  useEffect(() => {
    incidentPageRef.current = incidentPage;
  }, [incidentPage]);

  const loadAll = useCallback(async () => {
    try {
      const [detailRes, statsRes] = await Promise.all([
        api.get(`/agents/${id}`),
        api.get(`/agents/${id}/stats?range=${range}`),
      ]);
      setAgent(detailRes.data.agent);
      setSummary(detailRes.data.summary);
      setStats(statsRes.data.stats);
    } catch (err) {
      if (err.response?.status === 404) {
        enqueueSnackbar(t('Agent tidak ditemukan.'), { variant: 'error' });
        navigate('/agents', { replace: true });
      } else {
        enqueueSnackbar(t('Gagal memuat data agent.'), { variant: 'error' });
      }
    }
  }, [id, range, enqueueSnackbar, navigate, t]);

  const loadIncidents = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(incidentPage),
        limit: String(INCIDENT_PAGE_SIZE),
      });
      const res = await api.get(`/agents/${id}/incidents?${params.toString()}`);
      setIncidents(res.data.incidents);
      setIncidentTotal(res.data.total);
      // Catat id yang tampil agar event socket bisa membedakan insiden baru
      // dengan insiden yang hanya berubah status (resolve/update).
      const ids = incidentIdsRef.current;
      res.data.incidents.forEach((incident) => ids.add(incident._id));
    } catch {
      setIncidents([]);
      setIncidentTotal(0);
    }
  }, [id, incidentPage]);

  const loadMetrics = useCallback(async () => {
    try {
      const res = await api.get(`/agents/${id}/metrics?range=${range}`);
      setMetrics(res.data.metrics);
    } catch {
      setMetrics([]);
    }
  }, [id, range]);

  const loadLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(logPage), limit: String(LOG_PAGE_SIZE) });
      if (logLevel) params.set('level', logLevel);
      const res = await api.get(`/agents/${id}/logs?${params.toString()}`);
      setLogs(res.data.logs);
      setLogTotal(res.data.total);
    } catch {
      setLogs([]);
      setLogTotal(0);
    }
  }, [id, logPage, logLevel]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Kembali ke awal daftar insiden setiap kali halaman diganti.
  useEffect(() => {
    if (!incidentPageInitialized.current) {
      incidentPageInitialized.current = true;
      return;
    }
    incidentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [incidentPage]);

  // Kembali ke awal daftar log setiap kali halaman diganti.
  useEffect(() => {
    if (!logPageInitialized.current) {
      logPageInitialized.current = true;
      return;
    }
    logSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [logPage]);

  useSocketEvent('agent:update', (updated) => {
    if (updated?._id === id) setAgent((prev) => ({ ...prev, ...updated }));
  });

  useSocketEvent('agent:heartbeat', ({ agentId, metric }) => {
    if (agentId !== id) return;
    setMetrics((prev) => [...prev, metric].slice(-2000));
    setAgent((prev) =>
      prev
        ? {
            ...prev,
            currentStatus: 'online',
            lastSeenAt: metric.recordedAt,
            currentMetrics: metric,
          }
        : prev,
    );
  });

  useSocketEvent('agent:incident', (incident) => {
    if (incident?.agent !== id && incident?.agent?._id !== id) return;

    // Insiden baru (belum pernah tampil) hanya disisipkan saat berada di
    // halaman pertama, agar daftar tetap konsisten dengan pagination
    // server-side. Insiden yang sudah tampil di halaman ini selalu
    // diperbarui in-place (mis. saat berubah menjadi resolved).
    const isNew = !incidentIdsRef.current.has(incident._id);
    if (isNew) {
      incidentIdsRef.current.add(incident._id);
      setIncidentTotal((prev) => prev + 1);
      if (incidentPageRef.current !== 1) return;
    }

    setIncidents((prev) => {
      if (!prev.some((i) => i._id === incident._id)) {
        // Hanya sisipkan insiden baru yang berstatus ongoing; insiden yang
        // sudah selesai tidak perlu muncul di puncak daftar.
        if (incident.status !== 'ongoing') return prev;
        return [incident, ...prev].slice(0, INCIDENT_PAGE_SIZE);
      }
      return prev.map((i) => (i._id === incident._id ? incident : i));
    });
  });

  useSocketEvent('agent:log', ({ agentId, log }) => {
    if (agentId !== id) return;
    const activeLevel = logLevelRef.current;
    const activePage = logPageRef.current;
    const matchesLevel = !activeLevel || log?.level === activeLevel;
    if (matchesLevel) setLogTotal((prev) => prev + 1);
    // Hanya sisipkan log baru bila sedang di halaman pertama agar daftar
    // tetap konsisten dengan pagination server-side.
    if (activePage !== 1 || !matchesLevel) return;
    setLogs((prev) => [log, ...prev].slice(0, LOG_PAGE_SIZE));
  });

  const handleToggle = async () => {
    try {
      const res = await api.patch(`/agents/${id}/toggle`);
      setAgent(res.data.agent);
      enqueueSnackbar(res.data.agent.isActive ? t('Agent diaktifkan.') : t('Agent dinonaktifkan.'), {
        variant: 'success',
      });
    } catch {
      enqueueSnackbar(t('Gagal mengubah status agent.'), { variant: 'error' });
    }
  };

  const handleUpdate = async (payload) => {
    const res = await api.put(`/agents/${id}`, payload);
    setAgent(res.data.agent);
    enqueueSnackbar(t('Agent diperbarui.'), { variant: 'success' });
  };

  const handleRegenerateToken = async () => {
    try {
      const res = await api.post(`/agents/${id}/token`);
      setIssuedToken(res.data.token);
      setTokenOpen(true);
    } catch {
      enqueueSnackbar(t('Gagal membuat token baru.'), { variant: 'error' });
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/agents/${id}`);
      enqueueSnackbar(t('Agent dihapus.'), { variant: 'success' });
      navigate('/agents', { replace: true });
    } catch {
      enqueueSnackbar(t('Gagal menghapus agent.'), { variant: 'error' });
      setDeleting(false);
    }
  };

  const status = agent ? agentStatus(agent) : 'pending';
  const current = agent?.currentMetrics || {};
  const hardware = agent?.hardware || {};
  const totalLogPages = Math.max(1, Math.ceil(logTotal / LOG_PAGE_SIZE));
  const totalIncidentPages = Math.max(1, Math.ceil(incidentTotal / INCIDENT_PAGE_SIZE));

  // Jaga agar halaman aktif tidak melewati jumlah halaman yang tersedia.
  useEffect(() => {
    if (logPage > totalLogPages) setLogPage(totalLogPages);
  }, [logPage, totalLogPages]);

  useEffect(() => {
    if (incidentPage > totalIncidentPages) setIncidentPage(totalIncidentPages);
  }, [incidentPage, totalIncidentPages]);


  const storageSummary = useMemo(() => {
    const samples = metrics.filter((m) => Number.isFinite(Number(m.diskUsedGb))).map((m) => Number(m.diskUsedGb));
    if (samples.length === 0) {
      return { day: null, month: null, year: null, latest: current.diskUsedGb ?? null };
    }

    const dayMs = 24 * 60 * 60 * 1000;
    const ranges = [
      { label: 'day', ms: dayMs },
      { label: 'month', ms: 30 * dayMs },
      { label: 'year', ms: 365 * dayMs },
    ];

    const next = {};
    for (const range of ranges) {
      const subset = metrics.filter((m) => {
        const when = new Date(m.recordedAt).getTime();
        return !Number.isNaN(when) && when >= Date.now() - range.ms && Number.isFinite(Number(m.diskUsedGb));
      });
      if (subset.length === 0) {
        next[range.label] = null;
        continue;
      }
      const values = subset.map((m) => Number(m.diskUsedGb));
      next[range.label] = values.reduce((sum, value) => sum + value, 0) / values.length;
    }

    return { ...next, latest: current.diskUsedGb ?? samples[samples.length - 1] ?? null };
  }, [current.diskUsedGb, metrics]);

  const loadAverageLabel = useMemo(() => {
    const la = current.loadAverage;
    if (!Array.isArray(la) || la.length === 0) return '—';
    return la.map((v) => Number(v).toFixed(2)).join(' / ');
  }, [current.loadAverage]);

  if (!agent || !stats) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  return (
    <Box>
      <Button
        startIcon={<ArrowBackRoundedIcon />}
        color="inherit"
        onClick={() => navigate('/agents')}
        sx={{ mb: 2 }}
      >
        {t('Kembali')}
      </Button>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box sx={{ minWidth: 0, width: { xs: '100%', sm: 'auto' }, flex: { sm: 1 } }}>
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{ mb: 0.5, flexWrap: 'wrap', rowGap: 1, minWidth: 0 }}
          >
            <Typography
              variant="h3"
              sx={{
                minWidth: 0,
                flex: '1 1 auto',
                overflowWrap: 'anywhere',
                fontSize: { xs: '1.75rem', sm: '2.25rem', md: '3rem' },
              }}
            >
              {agent.name}
            </Typography>
            <StatusBadge status={status} isActive={agent.isActive} />
          </Stack>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono }}
          >
            {targetLabel(agent)}
            {agent.ipAddress ? ` · ${agent.ipAddress}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            {t('OS: {os} · Kernel: {kernel}', {
              os:
                [agent.distro || agent.os_info?.distro || agent.os_info?.name, agent.distroVersion || agent.os_info?.distroVersion]
                  .filter(Boolean)
                  .join(' ') || t('Belum terdeteksi'),
              kernel: agent.kernel || agent.os_info?.kernel || t('Belum terdeteksi'),
            })}
            {agent.arch || agent.os_info?.arch ? ` · ${agent.arch || agent.os_info?.arch}` : ''}
          </Typography>
          {agent.tags?.length ? (
            <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap', gap: 1 }}>
              {agent.tags.map((tag) => (
                <Chip key={tag} label={`#${tag}`} size="small" variant="outlined" />
              ))}
            </Stack>
          ) : null}
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{ flexShrink: 0, flexWrap: 'wrap', alignSelf: { xs: 'flex-start', sm: 'auto' } }}
        >
          <Tooltip title={agent.isActive ? t('Nonaktifkan') : t('Aktifkan')}>
            <IconButton onClick={handleToggle}>
              {agent.isActive ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}
            </IconButton>
          </Tooltip>
          <Tooltip title={t('Ubah')}>
            <IconButton onClick={() => setEditOpen(true)}>
              <EditRoundedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('Token Baru')}>
            <IconButton onClick={handleRegenerateToken}>
              <VpnKeyRoundedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('Hapus')}>
            <IconButton color="error" onClick={() => setDeleteOpen(true)}>
              <DeleteRoundedIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      <Stack direction="row" spacing={2} sx={{ mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <StatCard label="CPU" value={formatPercent(current.cpuPercent)} />
        <StatCard label="Memori" value={formatPercent(current.memoryPercent)} />
        <StatCard label="Disk" value={formatPercent(current.diskPercent)} />
        <StatCard label="Load Average" value={loadAverageLabel} />
        <StatCard label="Uptime" value={formatUptime(current.uptimeSeconds, t)} />
        <StatCard label="Proses" value={current.processCount ?? '—'} />
      </Stack>

      <Stack direction="row" spacing={2} sx={{ mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <StatCard label="Insiden Berlangsung" value={summary?.ongoingIncidents ?? 0} color="error.main" />
        <StatCard label="Total Insiden" value={summary?.incidentCount ?? 0} />
        <StatCard label="Total Sampel" value={summary?.metricCount ?? 0} />
        <StatCard label="Rata-rata CPU" value={formatPercent(stats.avg?.cpuPercent)} />
        <StatCard label="Rata-rata Memori" value={formatPercent(stats.avg?.memoryPercent)} />
        <StatCard label="Rata-rata Disk" value={formatPercent(stats.avg?.diskPercent)} />
      </Stack>

      <Typography variant="h6" sx={{ mb: 1.5 }}>
        {t('Perangkat & Penyimpanan')}
      </Typography>
      <Paper variant="outlined" sx={{ mb: 3, p: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ flexWrap: 'wrap', gap: 2 }}>
          <Box sx={{ flex: 1, minWidth: 180 }}>
            <Typography variant="caption" color="text.secondary">CPU</Typography>
            <Typography variant="body1" fontWeight={600}>{hardware.cpuModel || agent.distro || '—'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {hardware.cpuCores ? `${hardware.cpuCores} core` : t('CPU terdeteksi')}
            </Typography>
          </Box>
          <Box sx={{ flex: 1, minWidth: 180 }}>
            <Typography variant="caption" color="text.secondary">{t('Memori')}</Typography>
            <Typography variant="body1" fontWeight={600}>{hardware.memoryTotalMb ? `${(hardware.memoryTotalMb / 1024).toFixed(1)} GB` : t('Belum terdeteksi')}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t('Pemakaian saat ini:')} {formatPercent(current.memoryPercent)}
            </Typography>
          </Box>
          <Box sx={{ flex: 1, minWidth: 180 }}>
            <Typography variant="caption" color="text.secondary">{t('Penyimpanan')}</Typography>
            <Typography variant="body1" fontWeight={600}>{hardware.diskTotalGb ? `${Number(hardware.diskTotalGb).toFixed(1)} GB` : formatStorageGb(current.diskUsedGb)}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t('Terpakai sekarang:')} {formatStorageGb(current.diskUsedGb)}
            </Typography>
          </Box>
        </Stack>
        {(hardware.storage?.length || 0) > 0 && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>{t('HDD / SSD')}</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ flexWrap: 'wrap', gap: 2 }}>
              {hardware.storage.slice(0, 4).map((device) => (
                <Box key={`${device.name}-${device.size}`} sx={{ flex: '1 1 180px', p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
                  <Typography variant="body2" fontWeight={600}>{formatStorageLabel(device, t)}</Typography>
                  <Typography variant="caption" color="text.secondary">{device.name || t('Disk')} · {device.size || t('ukuran tidak tersedia')}</Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ mb: 3, p: 2 }}>
        <Typography variant="subtitle2" sx={{ mb: 1.5 }}>{t('Pemakaian HDD / SSD (GB)')}</Typography>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ flexWrap: 'wrap', gap: 2 }}>
          <StatCard label="Hari ini" value={storageSummary.day == null ? '—' : formatNumber(storageSummary.day, 1)} />
          <StatCard label="Bulan ini" value={storageSummary.month == null ? '—' : formatNumber(storageSummary.month, 1)} />
          <StatCard label="Tahun ini" value={storageSummary.year == null ? '—' : formatNumber(storageSummary.year, 1)} />
          <StatCard label="Terakhir" value={storageSummary.latest == null ? '—' : formatNumber(storageSummary.latest, 1)} />
        </Stack>
      </Paper>

      <Typography variant="h6" sx={{ mb: 1.5 }}>
        {t('Status Service')}
      </Typography>
      <Paper variant="outlined" sx={{ mb: 3 }}>
        {/* Service init (systemd / OpenRC) */}
        {!agent.currentServices || agent.currentServices.source === 'none' || !agent.currentServices.checkedAt ? (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <Typography color="text.secondary">
              {t('Belum ada data service. Pastikan agent berjalan di host dengan systemd atau OpenRC.')}
            </Typography>
          </Box>
        ) : agent.currentServices.failed.length === 0 ? (
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ px: 2.5, py: 2 }}>
            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'status.up' }} />
            <Typography variant="body2">
              {t('Semua service berjalan normal ({source}).', { source: agent.currentServices.source })}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
              {t('Dicek {time}', { time: new Date(agent.currentServices.checkedAt).toLocaleString(locale) })}
            </Typography>
          </Stack>
        ) : (
          <>
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ px: 2.5, py: 1.5, borderBottom: (theme) => `1px solid ${theme.palette.surface.line}` }}
            >
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'status.down' }} />
              <Typography variant="body2" fontWeight={600}>
                {t('{n} service gagal ({source})', {
                  n: agent.currentServices.failed.length,
                  source: agent.currentServices.source,
                })}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>
                {t('Dicek {time}', { time: new Date(agent.currentServices.checkedAt).toLocaleString(locale) })}
              </Typography>
            </Stack>
            {agent.currentServices.failed.map((svc) => (
              <Stack
                key={svc.name}
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1}
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                sx={{ px: 2.5, py: 1.25, borderBottom: (theme) => `1px solid ${theme.palette.surface.line}`, '&:last-of-type': { borderBottom: 'none' } }}
              >
                <Typography
                  variant="body2"
                  fontWeight={600}
                  sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, wordBreak: 'break-all' }}
                >
                  {svc.name}
                </Typography>
                <Chip
                  size="small"
                  label={svc.state || 'failed'}
                  color="error"
                  variant="outlined"
                  sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, fontSize: '0.65rem' }}
                />
                {svc.description && (
                  <Typography variant="caption" color="text.secondary">
                    {svc.description}
                  </Typography>
                )}
              </Stack>
            ))}
          </>
        )}

        {/* Platform container / virtualisasi — hanya tampil di bawah service init.
            `checkedAt` platform mengikuti jam laporan terakhir agent. */}
        {(agent.currentServices?.docker ||
          agent.currentServices?.kubernetes ||
          agent.currentServices?.proxmox) && (
          <Box
            sx={{
              borderTop: (theme) => `1px solid ${theme.palette.surface.line}`,
            }}
          >
            <Typography variant="subtitle2" sx={{ px: 2.5, pt: 2 }}>
              {t('Container & Virtualisasi')}
            </Typography>
            <PlatformSection
              title="Docker"
              subtitle="Kontainer"
              platform={
                agent.currentServices?.docker
                  ? { ...agent.currentServices.docker, checkedAt: agent.currentServices.checkedAt }
                  : null
              }
            />
            <PlatformSection
              title="Kubernetes"
              subtitle="Pod"
              platform={
                agent.currentServices?.kubernetes
                  ? { ...agent.currentServices.kubernetes, checkedAt: agent.currentServices.checkedAt }
                  : null
              }
            />
            <PlatformSection
              title="Proxmox VE"
              subtitle={
                agent.currentServices?.proxmox?.kind
                  ? t('Guest ({kind})', { kind: agent.currentServices.proxmox.kind })
                  : 'Guest'
              }
              platform={
                agent.currentServices?.proxmox
                  ? { ...agent.currentServices.proxmox, checkedAt: agent.currentServices.checkedAt }
                  : null
              }
            />
          </Box>
        )}
      </Paper>

      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{ mb: 1.5 }}
      >
        <Typography variant="h6">{t('Grafik Metrik')}</Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={range}
          onChange={(e, value) => value && setRange(value)}
        >
          {RANGES.map((r) => (
            <ToggleButton key={r.value} value={r.value}>
              {t(r.label)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' },
          gap: 2,
          mb: 3,
        }}
      >
        <MetricChart
          title="CPU"
          metrics={metrics}
          field="cpuPercent"
          unit="%"
          color="#F0A94E"
        />
        <MetricChart
          title="Memori"
          metrics={metrics}
          field="memoryPercent"
          unit="%"
          color="#34D399"
        />
        <MetricChart
          title="Disk"
          metrics={metrics}
          field="diskPercent"
          unit="%"
          color="#E8B23D"
        />
        <MetricChart
          title="Load Average (1m)"
          metrics={metrics.map((m) => ({
            ...m,
            load1: Array.isArray(m.loadAverage) ? m.loadAverage[0] : null,
          }))}
          field="load1"
          unit=""
          color="#F5484B"
        />
      </Box>

      <Typography variant="h6" sx={{ mb: 1.5 }}>
        {t('Insiden')}
      </Typography>
      <Box ref={incidentSectionRef} sx={{ scrollMarginTop: 16 }}>
        <Paper variant="outlined" sx={{ mb: 1 }}>
          {incidents.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 4 }}>
              <Typography color="text.secondary">{t('Belum ada insiden tercatat.')}</Typography>
            </Box>
          ) : (
            incidents.map((incident) => <IncidentRow key={incident._id} incident={incident} />)
          )}
        </Paper>
        <LogPagination
          page={Math.min(incidentPage, totalIncidentPages)}
          totalPages={totalIncidentPages}
          total={incidentTotal}
          pageSize={INCIDENT_PAGE_SIZE}
          itemLabel="insiden"
          onChange={setIncidentPage}
        />
      </Box>

      <Box ref={logSectionRef} sx={{ scrollMarginTop: 16 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', sm: 'center' }}
          spacing={1.5}
          sx={{ mb: 1.5 }}
        >
          <Box>
            <Typography variant="h6">{t('Log Agent')}</Typography>
            {/* Retensi diatur server lewat AGENT_LOG_RETENTION_DAYS (index TTL),
                jadi log lama hilang sendiri dan tidak memenuhi storage. */}
            <Typography variant="caption" color="text.secondary">
              {t('Log lama (default 7 hari) dihapus otomatis oleh server.')}
            </Typography>
          </Box>
          <TextField
            select
            size="small"
            value={logLevel}
            onChange={(e) => {
              setLogLevel(e.target.value);
              setLogPage(1);
            }}
            sx={{ minWidth: { xs: '100%', sm: 160 }, width: { xs: '100%', sm: 'auto' } }}
            SelectProps={{ displayEmpty: true }}
          >
            {LOG_LEVELS.map((l) => (
              <MenuItem key={l.value} value={l.value}>
                {t(l.label)}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        <Paper variant="outlined" sx={{ mb: 2, overflow: 'hidden' }}>
          {logs.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 4 }}>
              <Typography color="text.secondary">{t('Belum ada log.')}</Typography>
            </Box>
          ) : (
            logs.map((log) => (
              <Box
                key={log._id}
                sx={{
                  px: { xs: 1.5, sm: 2 },
                  py: 1,
                  borderBottom: (theme) => `1px solid ${theme.palette.surface.line}`,
                  '&:last-of-type': { borderBottom: 'none' },
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ flexWrap: 'wrap', rowGap: 0.5, mb: 0.25 }}
                >
                  <Chip
                    size="small"
                    label={log.level.toUpperCase()}
                    sx={{
                      fontFamily: (theme) => theme.typography.fontFamilyMono,
                      fontSize: '0.6rem',
                      color: LEVEL_COLOR[log.level] || 'text.secondary',
                    }}
                  />
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, minWidth: 0 }}
                  >
                    {new Date(log.loggedAt).toLocaleString(locale)}
                    {log.source ? ` · ${log.source}` : ''}
                  </Typography>
                </Stack>
                <Typography
                  variant="body2"
                  sx={{
                    fontFamily: (theme) => theme.typography.fontFamilyMono,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    overflowWrap: 'anywhere',
                    fontSize: { xs: '0.78rem', sm: '0.85rem' },
                  }}
                >
                  {log.message}
                </Typography>
              </Box>
            ))
          )}
        </Paper>

        <LogPagination
          page={Math.min(logPage, totalLogPages)}
          totalPages={totalLogPages}
          total={logTotal}
          pageSize={LOG_PAGE_SIZE}
          onChange={setLogPage}
        />
      </Box>

      <AgentFormDialog
        open={editOpen}
        initialAgent={agent}
        onClose={() => setEditOpen(false)}
        onSubmit={handleUpdate}
      />

      <TokenDialog open={tokenOpen} token={issuedToken} onClose={() => setTokenOpen(false)} />

      <ConfirmDialog
        open={deleteOpen}
        title={t('Hapus Agent')}
        description={t('Hapus agent "{name}"? Semua metrik, insiden, dan log terkait akan dihapus.', {
          name: agent.name,
        })}
        confirmLabel={t('Hapus')}
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteOpen(false)}
      />
    </Box>
  );
}
