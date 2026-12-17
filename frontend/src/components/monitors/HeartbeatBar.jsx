import { Box, Tooltip, useMediaQuery, useTheme } from '@mui/material';
import { useLanguage } from '../../context/LanguageContext.jsx';

function formatTime(iso, locale) {
  return new Date(iso).toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function barColor(theme, status) {
  return status === 'up' ? theme.palette.status.up : theme.palette.status.down;
}

export default function HeartbeatBar({ heartbeats = [], maxBars = 40, height = 28 }) {
  const { locale, t } = useLanguage();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // Di layar kecil batasi jumlah batang agar tiap batang tetap terbaca dan
  // deretan tidak meluber ke samping.
  const effectiveMaxBars = isMobile ? Math.min(maxBars, 40) : maxBars;
  const trimmed = heartbeats.slice(-effectiveMaxBars);
  const placeholders = Math.max(effectiveMaxBars - trimmed.length, 0);

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: { xs: '2px', sm: '3px' },
        width: '100%',
        minWidth: 0,
        height,
      }}
    >
      {Array.from({ length: placeholders }).map((_, i) => (
        <Box
          key={`ph-${i}`}
          sx={{ flex: 1, height: '100%', borderRadius: '3px', bgcolor: 'action.hover', minWidth: { xs: 0, sm: 3 } }}
        />
      ))}
      {trimmed.map((hb, i) => (
        <Tooltip
          key={hb._id || i}
          arrow
          title={
            <Box sx={{ fontFamily: (theme) => theme.typography.fontFamilyMono, fontSize: '0.7rem', lineHeight: 1.6 }}>
              <div>{formatTime(hb.checkedAt, locale)}</div>
              <div>{hb.status === 'up' ? `${hb.responseTime ?? '-'} ms` : hb.message || t('Down')}</div>
            </Box>
          }
        >
          <Box
            sx={{
              flex: 1,
              height: '100%',
              borderRadius: '3px',
              bgcolor: (theme) => barColor(theme, hb.status),
              minWidth: { xs: 0, sm: 3 },
              cursor: 'pointer',
              transition: 'opacity 0.15s',
              '&:hover': { opacity: 0.75 },
            }}
          />
        </Tooltip>
      ))}
    </Box>
  );
}
