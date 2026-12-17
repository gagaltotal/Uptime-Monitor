import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteRoundedIcon from '@mui/icons-material/DeleteRounded';
import VpnKeyRoundedIcon from '@mui/icons-material/VpnKeyRounded';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import TerminalRoundedIcon from '@mui/icons-material/TerminalRounded';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from 'notistack';
import api from '../api/axios';
import { useSocketEvent } from '../hooks/useSocket';
import { StatusDot, StatusBadge } from '../components/monitors/StatusPieces';
import ConfirmDialog from '../components/common/ConfirmDialog';
import ListPagination, { DEFAULT_PAGE_SIZE } from '../components/common/ListPagination';
import { useLanguage } from '../context/LanguageContext.jsx';

const REFRESH_INTERVAL_MS = 60 * 1000;

const INTERVAL_OPTIONS = [
  { value: 20, label: '20 detik' },
  { value: 30, label: '30 detik' },
  { value: 60, label: '1 menit' },
  { value: 120, label: '2 menit' },
  { value: 300, label: '5 menit' },
  { value: 600, label: '10 menit' },
  { value: 1800, label: '30 menit' },
  { value: 3600, label: '1 jam' },
];

const emptyForm = {
  name: '',
  description: '',
  hostname: '',
  distro: '',
  ipAddress: '',
  tags: [],
  interval: 60,
  isActive: true,
  notificationChannels: [],
};

function agentStatus(agent) {
  if (!agent.isActive) return 'paused';
  return agent.currentStatus === 'online' ? 'up' : 'down';
}

function lastSeenLabel(agent, t) {
  if (!agent.lastSeenAt) return t('Belum pernah');
  const diff = Date.now() - new Date(agent.lastSeenAt).getTime();
  const seconds = Math.max(0, Math.floor(diff / 1000));
  if (seconds < 60) return t('{n} detik lalu', { n: seconds });
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('{n} menit lalu', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('{n} jam lalu', { n: hours });
  return t('{n} hari lalu', { n: Math.floor(hours / 24) });
}

function targetLabel(agent) {
  return agent.hostname || agent.ipAddress || agent.distro || '—';
}

// Clipboard API hanya tersedia di konteks aman (HTTPS / localhost).
// Jika tidak tersedia (mis. akses via HTTP), gunakan fallback execCommand.
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // lanjut ke fallback
    }
  }
  const container = document.activeElement?.closest('[role="dialog"]') || document.body;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '0';
  ta.style.left = '0';
  ta.style.opacity = '0';
  container.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  container.removeChild(ta);
  return ok;
}

function AgentRow({ agent, onEdit, onDelete, onToggle, onRegenerateToken }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [anchorEl, setAnchorEl] = useState(null);
  const openMenu = (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };
  const closeMenu = () => setAnchorEl(null);

  const status = agentStatus(agent);
  const stripeColor =
    status === 'up' ? 'status.up' : status === 'down' ? 'status.down' : 'status.paused';

  return (
    <Box
      onClick={() => navigate(`/agents/${agent._id}`)}
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        px: 2,
        py: 1.5,
        cursor: 'pointer',
        borderBottom: (theme) => `1px solid ${theme.palette.surface.line}`,
        '&:last-of-type': { borderBottom: 'none' },
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 3,
          bgcolor: stripeColor,
        }}
      />
      <Box sx={{ minWidth: 0, flex: '1 1 auto' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <StatusDot status={status} isActive={agent.isActive} />
          <Typography sx={{ fontWeight: 600 }} noWrap>
            {agent.name}
          </Typography>
        </Stack>
        <Typography
          variant="caption"
          noWrap
          sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, color: 'text.secondary' }}
        >
          {targetLabel(agent)}
          {agent.distro ? ` · ${agent.distro}` : ''}
        </Typography>
        {agent.tags?.length ? (
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
            {agent.tags.slice(0, 3).map((tag) => (
              <Chip key={tag} label={`#${tag}`} size="small" variant="outlined" sx={{ height: 20, fontSize: '0.65rem' }} />
            ))}
          </Stack>
        ) : null}
      </Box>
      <Box sx={{ width: 140, display: { xs: 'none', md: 'block' } }}>
        <Typography variant="caption" color="text.secondary" display="block">
          {t('Terakhir terlihat')}
        </Typography>
        <Typography variant="body2" sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono }}>
          {lastSeenLabel(agent, t)}
        </Typography>
      </Box>
      <Box sx={{ width: 96, display: { xs: 'none', sm: 'block' } }}>
        <StatusBadge status={status} isActive={agent.isActive} />
      </Box>
      <IconButton size="small" aria-label={t('Menu tindakan {name}', { name: agent.name })} onClick={openMenu}>
        <MoreVertRoundedIcon fontSize="small" />
      </IconButton>
      <Menu anchorEl={anchorEl} open={!!anchorEl} onClose={closeMenu} onClick={(event) => event.stopPropagation()}>
        <MenuItem
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
            onToggle(agent);
          }}
        >
          <ListItemIcon>
            {agent.isActive ? (
              <PauseRoundedIcon fontSize="small" />
            ) : (
              <PlayArrowRoundedIcon fontSize="small" />
            )}
          </ListItemIcon>
          <ListItemText>{agent.isActive ? t('Nonaktifkan') : t('Aktifkan')}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
            onEdit(agent);
          }}
        >
          <ListItemIcon>
            <EditRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>{t('Ubah')}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
            onRegenerateToken(agent);
          }}
        >
          <ListItemIcon>
            <VpnKeyRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>{t('Token Baru')}</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
            onDelete(agent);
          }}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon>
            <DeleteRoundedIcon fontSize="small" color="error" />
          </ListItemIcon>
          <ListItemText>{t('Hapus')}</ListItemText>
        </MenuItem>
      </Menu>
    </Box>
  );
}

export function AgentFormDialog({ open, initialAgent, onClose, onSubmit }) {
  const { t } = useLanguage();
  const [form, setForm] = useState(emptyForm);
  const [tagInput, setTagInput] = useState('');
  const [channels, setChannels] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fullScreen = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  const isEdit = !!initialAgent;

  useEffect(() => {
    if (!open) return;
    setError('');
    api
      .get('/notification-channels')
      .then((res) => setChannels(res.data.channels || []))
      .catch(() => setChannels([]));
    if (initialAgent) {
      setForm({
        name: initialAgent.name || '',
        description: initialAgent.description || '',
        hostname: initialAgent.hostname || '',
        distro: initialAgent.distro || '',
        ipAddress: initialAgent.ipAddress || '',
        tags: initialAgent.tags || [],
        interval: initialAgent.interval || 60,
        isActive: initialAgent.isActive !== false,
        notificationChannels: (initialAgent.notificationChannels || []).map(
          (c) => c._id || c
        ),
      });
    } else {
      setForm(emptyForm);
    }
    setTagInput('');
  }, [open, initialAgent]);

  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const addTags = (value) => {
    const newTags = String(value || '').split(',').map((tag) => tag.trim()).filter(Boolean);
    if (newTags.length) {
      setForm((current) => ({
        ...current,
        tags: Array.from(new Set([...current.tags, ...newTags])).slice(0, 20),
      }));
    }
    setTagInput('');
  };

  const selectedChannelObjects = useMemo(
    () => channels.filter((c) => form.notificationChannels.includes(c._id)),
    [channels, form.notificationChannels]
  );

  const handleSubmit = async () => {
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        name: form.name.trim(),
        description: form.description,
        hostname: form.hostname,
        distro: form.distro,
        ipAddress: form.ipAddress,
        tags: Array.from(
          new Set(
            [...form.tags, ...tagInput.split(',')]
              .map((tag) => String(tag).trim())
              .filter(Boolean)
          )
        ).slice(0, 20),
        interval: Number(form.interval),
        isActive: form.isActive,
        notificationChannels: form.notificationChannels,
      });
    } catch (err) {
      setError(err.response?.data?.message || t('Gagal menyimpan agent.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth fullScreen={fullScreen}>
      <DialogTitle>{isEdit ? t('Ubah Agent') : t('Tambah Agent')}</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 }, py: 2.5 }}>
        <Stack spacing={2.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label={t('Nama')}
            value={form.name}
            onChange={set('name')}
            autoFocus
            fullWidth
            required
          />
          <TextField
            label={t('Deskripsi')}
            value={form.description}
            onChange={set('description')}
            fullWidth
            multiline
            minRows={2}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label={t('Hostname')}
              value={form.hostname}
              onChange={set('hostname')}
              fullWidth
            />
            <TextField
              label={t('Distro')}
              value={form.distro}
              onChange={set('distro')}
              fullWidth
            />
          </Stack>
          <TextField
            label={t('Alamat IP')}
            value={form.ipAddress}
            onChange={set('ipAddress')}
            fullWidth
          />
          <Autocomplete
            multiple
            freeSolo
            options={[]}
            value={form.tags}
            inputValue={tagInput}
            onInputChange={(_, value) => setTagInput(value)}
            onChange={(_, value) => {
              setForm((current) => ({
                ...current,
                tags: Array.from(new Set(value.map((tag) => String(tag).trim()).filter(Boolean))).slice(0, 20),
              }));
              setTagInput('');
            }}
            onBlur={() => tagInput.trim() && addTags(tagInput)}
            renderTags={(value, getTagProps) =>
              value.map((tag, index) => (
                <Chip variant="outlined" size="small" label={tag} {...getTagProps({ index })} />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label={t('Tag (opsional)')}
                placeholder={form.tags.length ? '' : t('Contoh: server, production')}
                helperText={t('Tekan Enter atau koma untuk menambahkan tag.')}
                inputProps={{
                  ...params.inputProps,
                  onKeyDown: (event) => {
                    params.inputProps.onKeyDown?.(event);
                    if (event.key === ',') {
                      event.preventDefault();
                      addTags(tagInput);
                    }
                  },
                }}
              />
            )}
          />
          <Divider />
          <TextField
            select
            label={t('Interval')}
            value={form.interval}
            onChange={set('interval')}
            fullWidth
          >
            {INTERVAL_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {t(opt.label)}
              </MenuItem>
            ))}
          </TextField>
          <FormControlLabel
            control={<Switch checked={form.isActive} onChange={set('isActive')} />}
            label={t('Aktif')}
          />
          <Autocomplete
            multiple
            options={channels}
            getOptionLabel={(option) => `${option.name} (${option.type})`}
            value={selectedChannelObjects}
            onChange={(_, value) =>
              setForm((prev) => ({
                ...prev,
                notificationChannels: value.map((c) => c._id),
              }))
            }
            renderInput={(params) => (
              <TextField {...params} label={t('Kanal Notifikasi')} placeholder={t('Pilih kanal')} />
            )}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, gap: 1 }}>
        <Button onClick={onClose} color="inherit" disabled={saving}>
          {t('Batal')}
        </Button>
        <Button
          onClick={handleSubmit}
          variant="contained"
          disabled={saving || !form.name.trim()}
          fullWidth={fullScreen}
        >
          {isEdit ? t('Simpan Perubahan') : t('Tambah Agent')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function TokenDialog({ open, token, onClose }) {
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useLanguage();
  const copy = async () => {
    const ok = await copyText(token || '');
    enqueueSnackbar(
      ok ? t('Token disalin ke clipboard.') : t('Gagal menyalin token. Salin secara manual.'),
      { variant: ok ? 'success' : 'error' }
    );
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('Token Agent')}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="warning">
            {t('Simpan token ini sekarang. Token hanya ditampilkan sekali dan tidak dapat dilihat lagi.')}
          </Alert>
          <TextField
            value={token || ''}
            fullWidth
            InputProps={{
              readOnly: true,
              sx: { fontFamily: (theme) => theme.typography.fontFamilyMono },
              endAdornment: (
                <InputAdornment position="end">
                  <Tooltip title={t('Salin')}>
                    <IconButton onClick={copy} edge="end">
                      <ContentCopyRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ),
            }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} variant="contained">
          {t('Tutup')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const AGENT_RAW_BASE =
  'https://raw.githubusercontent.com/gagaltotal/Uptime-Monitor/refs/heads/main/agent';

const AGENT_FILES = [
  {
    file: 'uptime-agent.sh',
    label: 'Skrip agent',
    desc: 'Pengumpul metrik & pelapor service gagal (bash, semua distro Linux).',
  },
  {
    file: 'agent.conf.example',
    label: 'Contoh konfigurasi',
    desc: 'Template /etc/uptime-agent/agent.conf.',
  },
  {
    file: 'uptime-agent.service',
    label: 'Unit systemd',
    desc: 'Untuk menjalankan agent sebagai service (systemd).',
  },
];

const INSTALL_STEPS = [
  {
    title: 'Buat agent di dashboard',
    body: 'Klik "Tambah Agent", isi nama, lalu salin token agt_... yang muncul. Token hanya ditampilkan sekali.',
  },
  {
    title: 'Unduh file agent',
    body: 'Unduh skrip dan contoh konfigurasi dari tombol di bawah ini (diambil langsung dari repository GitHub).',
  },
  {
    title: 'Pasang skrip di server target',
    body: 'Jalankan perintah instalasi (lihat contoh di bawah) sebagai root atau dengan sudo di server yang ingin dipantau.',
  },
  {
    title: 'Isi konfigurasi',
    body: 'Edit /etc/uptime-agent/agent.conf: isi UPTIME_SERVER_URL (URL dashboard) dan UPTIME_AGENT_TOKEN (token dari langkah 1).',
  },
  {
    title: 'Jalankan & verifikasi',
    body: 'Aktifkan service dengan systemd atau OpenRC, lalu cek di halaman detail agent apakah status sudah Online.',
  },
];

const SYSTEMD_INSTALL = `# 1. Buat user khusus & direktori konfigurasi
sudo useradd --system --no-create-home --shell /usr/sbin/nologin uptime-agent 2>/dev/null || true
sudo install -d -m 750 -o root -g uptime-agent /etc/uptime-agent

# Agar kontainer Docker terbaca, tambahkan user agent ke grup "docker"
# (lewati bila Docker tidak dipasang di host ini):
sudo usermod -aG docker uptime-agent 2>/dev/null || true

# Agar guest Proxmox (pct/qm) terbaca, tambahkan user agent ke grup pemilik
# /etc/pve (biasanya "www-data"; cek: stat -c '%G' /etc/pve) — lewati bila
# host ini bukan Proxmox VE:
sudo usermod -aG www-data uptime-agent 2>/dev/null || true

# 2. Pasang skrip & unit service
sudo install -m 755 uptime-agent.sh /usr/local/bin/uptime-agent.sh
sudo install -m 644 uptime-agent.service /etc/systemd/system/uptime-agent.service
sudo install -m 640 -o root -g uptime-agent agent.conf.example /etc/uptime-agent/agent.conf

# 3. Edit konfigurasi (URL & token), lalu aktifkan
sudo nano /etc/uptime-agent/agent.conf
sudo systemctl daemon-reload
sudo systemctl enable --now uptime-agent
sudo systemctl status uptime-agent`;

const OPENRC_INSTALL = `# Alpine / Gentoo / Devuan (OpenRC)
sudo install -m 755 uptime-agent.sh /usr/local/bin/uptime-agent.sh
sudo install -d -m 750 -o root -g root /etc/uptime-agent
sudo install -m 600 -o root -g root agent.conf.example /etc/uptime-agent/agent.conf
sudo nano /etc/uptime-agent/agent.conf
# Jalankan skrip di background sebagai service sederhana:
sudo sh -c 'nohup /usr/local/bin/uptime-agent.sh >/var/log/uptime-agent.log 2>&1 &'`;

function CodeBlock({ code }) {
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useLanguage();
  const copy = async () => {
    const ok = await copyText(code);
    enqueueSnackbar(ok ? t('Perintah disalin.') : t('Gagal menyalin perintah.'), {
      variant: ok ? 'success' : 'error',
    });
  };
  return (
    <Box sx={{ position: 'relative' }}>
      <Box
        component="pre"
        sx={{
          m: 0,
          p: 2,
          pr: 6,
          borderRadius: 2,
          bgcolor: 'action.hover',
          fontFamily: (theme) => theme.typography.fontFamilyMono,
          fontSize: '0.78rem',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          overflowX: 'auto',
        }}
      >
        {code}
      </Box>
      <Tooltip title={t('Salin')}>
        <IconButton size="small" onClick={copy} sx={{ position: 'absolute', top: 8, right: 8 }}>
          <ContentCopyRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

export function AgentInstallGuide() {
  const { t } = useLanguage();
  return (
    <Accordion disableGutters variant="outlined" sx={{ mb: 3, borderRadius: 2, '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <TerminalRoundedIcon fontSize="small" color="primary" />
          <Typography fontWeight={600}>{t('Panduan Instalasi Agent')}</Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={3}>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t('Langkah-langkah')}
            </Typography>
            <Stack component="ol" spacing={1.25} sx={{ pl: 2.5, m: 0 }}>
              {INSTALL_STEPS.map((step) => (
                <Box component="li" key={step.title}>
                  <Typography variant="body2" fontWeight={600}>
                    {t(step.title)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t(step.body)}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t('Unduh file agent')}
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} useFlexGap flexWrap="wrap">
              {AGENT_FILES.map((f) => (
                <Button
                  key={f.file}
                  component="a"
                  href={`${AGENT_RAW_BASE}/${f.file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  startIcon={<DownloadRoundedIcon />}
                  sx={{ justifyContent: 'flex-start', textAlign: 'left', flex: '1 1 200px' }}
                >
                  <Box>
                    <Typography variant="body2" fontWeight={600} component="span" display="block">
                      {t(f.label)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" component="span" display="block">
                      {f.file} — {t(f.desc)}
                    </Typography>
                  </Box>
                </Button>
              ))}
            </Stack>
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t('Instalasi dengan systemd (Debian, Ubuntu, RHEL, Fedora, Arch, openSUSE, dll.)')}
            </Typography>
            <CodeBlock code={SYSTEMD_INSTALL} />
          </Box>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t('Instalasi tanpa systemd (Alpine, Gentoo, Devuan — OpenRC)')}
            </Typography>
            <CodeBlock code={OPENRC_INSTALL} />
          </Box>

          <Alert severity="info">
            {t('Jalankan')} <code>uptime-agent.sh --selftest</code>{' '}
            {t('untuk memastikan metrik dan daftar service gagal terbaca sebelum agent dijalankan sebagai service. Agent wajib memiliki akses baca ke')}
            <code> /proc</code> {t('dan perintah')} <code>curl</code>.
          </Alert>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

export default function Agents() {
  const { enqueueSnackbar } = useSnackbar();
  const { t } = useLanguage();
  const [agents, setAgents] = useState(null);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [tokenTarget, setTokenTarget] = useState(null);
  const [issuedToken, setIssuedToken] = useState('');
  const [tokenOpen, setTokenOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const loadAgents = useCallback(async ({ silent } = {}) => {
    try {
      const res = await api.get('/agents');
      setAgents(res.data.agents || []);
    } catch {
      if (!silent) enqueueSnackbar(t('Gagal memuat daftar agent.'), { variant: 'error' });
      setAgents((prev) => prev ?? []);
    }
  }, [enqueueSnackbar, t]);

  useEffect(() => {
    loadAgents();
    const timer = setInterval(() => loadAgents({ silent: true }), REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [loadAgents]);

  useSocketEvent('agent:update', (updated) => {
    setAgents((prev) =>
      prev ? prev.map((a) => (a._id === updated._id ? { ...a, ...updated } : a)) : prev
    );
  });

  useSocketEvent('agent:heartbeat', ({ agentId, metric }) => {
    setAgents((prev) =>
      prev
        ? prev.map((a) =>
            a._id === agentId
              ? {
                  ...a,
                  currentStatus: 'online',
                  lastSeenAt: metric?.recordedAt || new Date().toISOString(),
                  currentMetrics: metric || a.currentMetrics,
                }
              : a
          )
        : prev
    );
  });

  const filteredAgents = useMemo(() => {
    if (!agents) return [];
    const term = search.trim().toLowerCase();
    if (!term) return agents;
    return agents.filter((a) =>
      [a.name, a.hostname, a.distro, a.ipAddress]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(term))
    );
  }, [agents, search]);

  const summary = useMemo(() => {
    const list = agents || [];
    return {
      total: list.length,
      online: list.filter((a) => a.isActive && a.currentStatus === 'online').length,
      offline: list.filter((a) => a.isActive && a.currentStatus !== 'online').length,
    };
  }, [agents]);

  // Pagination dihitung dari hasil pencarian agar isi baris dan kontrol
  // pagination selalu sinkron.
  const pageCount = Math.max(1, Math.ceil(filteredAgents.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginatedAgents = useMemo(
    () => filteredAgents.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredAgents, currentPage, pageSize]
  );

  // Kembali ke halaman 1 saat pencarian atau ukuran halaman berubah, dan jaga
  // halaman aktif tidak melewati jumlah halaman yang tersedia.
  useEffect(() => {
    setPage(1);
  }, [search, pageSize]);

  useEffect(() => {
    setPage((prev) => Math.min(prev, pageCount));
  }, [pageCount]);

  const handleCreateOrUpdate = async (payload) => {
    const normalized = {
      ...payload,
      tags: Array.from(new Set((payload.tags || []).map((tag) => String(tag).trim()).filter(Boolean))).slice(0, 20),
    };
    if (editingAgent) {
      const res = await api.put(`/agents/${editingAgent._id}`, normalized);
      const updated = res.data.agent;
      setAgents((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
      enqueueSnackbar(t('Agent diperbarui.'), { variant: 'success' });
    } else {
      const res = await api.post('/agents', normalized);
      const created = res.data.agent;
      setAgents((prev) => [created, ...(prev || [])]);
      setIssuedToken(res.data.token);
      setTokenOpen(true);
      // Agent baru ditempatkan di awal daftar; pastikan halaman aktif adalah
      // halaman pertama supaya baris tersebut terlihat setelah dialog ditutup.
      setPage(1);
      enqueueSnackbar(t('Agent ditambahkan.'), { variant: 'success' });
    }
    setFormOpen(false);
    setEditingAgent(null);
  };

  const handleToggle = async (agent) => {
    try {
      const res = await api.patch(`/agents/${agent._id}/toggle`);
      const updated = res.data.agent;
      setAgents((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
    } catch {
      enqueueSnackbar(t('Gagal mengubah status agent.'), { variant: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/agents/${deleteTarget._id}`);
      setAgents((prev) => prev.filter((a) => a._id !== deleteTarget._id));
      enqueueSnackbar(t('Agent dihapus.'), { variant: 'success' });
    } catch {
      enqueueSnackbar(t('Gagal menghapus agent.'), { variant: 'error' });
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleRegenerateToken = async (agent) => {
    try {
      const res = await api.post(`/agents/${agent._id}/token`);
      setIssuedToken(res.data.token);
      setTokenOpen(true);
    } catch {
      enqueueSnackbar(t('Gagal membuat token baru.'), { variant: 'error' });
    }
  };

  return (
    <Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h3">{t('Agent')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('Pantau server Linux melalui agent yang terpasang di setiap host.')}
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddRoundedIcon />}
          onClick={() => {
            setEditingAgent(null);
            setFormOpen(true);
          }}
        >
          {t('Tambah Agent')}
        </Button>
      </Stack>

      <Stack direction="row" spacing={3} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t('Total')}
          </Typography>
          <Typography variant="h6" sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono }}>
            {summary.total}
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t('Online')}
          </Typography>
          <Typography
            variant="h6"
            sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, color: 'status.up' }}
          >
            {summary.online}
          </Typography>
        </Box>
        <Box>
          <Typography variant="caption" color="text.secondary">
            {t('Terputus')}
          </Typography>
          <Typography
            variant="h6"
            sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, color: 'status.down' }}
          >
            {summary.offline}
          </Typography>
        </Box>
      </Stack>

      <AgentInstallGuide />

      <TextField
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('Cari agent...')}
        size="small"
        fullWidth
        sx={{ mb: 2 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchRoundedIcon fontSize="small" />
            </InputAdornment>
          ),
        }}
      />

      <Paper variant="outlined">
        {!agents ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        ) : filteredAgents.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6 }}>
            <DnsRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
            <Typography color="text.secondary">
              {agents.length === 0
                ? t('Belum ada agent. Tambahkan agent untuk mulai memantau server.')
                : t('Tidak ada agent yang cocok dengan pencarian.')}
            </Typography>
          </Box>
        ) : (
          paginatedAgents.map((agent) => (
            <AgentRow
              key={agent._id}
              agent={agent}
              onEdit={(a) => {
                setEditingAgent(a);
                setFormOpen(true);
              }}
              onDelete={setDeleteTarget}
              onToggle={handleToggle}
              onRegenerateToken={handleRegenerateToken}
            />
          ))
        )}
      </Paper>

      {agents && agents.length > 0 && filteredAgents.length > 0 && (
        <ListPagination
          page={currentPage}
          pageSize={pageSize}
          total={filteredAgents.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          itemLabel="agent"
        />
      )}

      <AgentFormDialog
        open={formOpen}
        initialAgent={editingAgent}
        onClose={() => {
          setFormOpen(false);
          setEditingAgent(null);
        }}
        onSubmit={handleCreateOrUpdate}
      />

      <TokenDialog open={tokenOpen} token={issuedToken} onClose={() => setTokenOpen(false)} />

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('Hapus Agent')}
        description={t('Hapus agent "{name}"? Semua metrik, insiden, dan log terkait akan dihapus.', {
          name: deleteTarget?.name || '',
        })}
        confirmLabel={t('Hapus')}
        destructive
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
