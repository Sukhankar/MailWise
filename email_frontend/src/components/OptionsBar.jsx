import { Box, Chip, FormControl, InputLabel, Link, MenuItem, Select, Stack, Typography } from '@mui/material';
import { INTENTS, LANGUAGES, LENGTHS, TONES } from '../constants';

export default function OptionsBar({
  tone,
  onToneChange,
  length,
  onLengthChange,
  language,
  onLanguageChange,
  intent,
  onIntentChange,
  hasCustomStyle,
  onEditStyle,
}) {
  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
        Reply options
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
        <FormControl fullWidth size="small">
          <InputLabel id="tone-label">Tone</InputLabel>
          <Select
            labelId="tone-label"
            value={tone}
            label="Tone"
            onChange={(e) => onToneChange(e.target.value)}
          >
            {TONES.map((option) => (
              <MenuItem key={option.value || 'none'} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl fullWidth size="small">
          <InputLabel id="length-label">Length</InputLabel>
          <Select
            labelId="length-label"
            value={length}
            label="Length"
            onChange={(e) => onLengthChange(e.target.value)}
          >
            {LENGTHS.map((option) => (
              <MenuItem key={option.value || 'default'} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl fullWidth size="small" sx={{ minWidth: { sm: 140 } }}>
          <InputLabel id="language-label">Language</InputLabel>
          <Select
            labelId="language-label"
            value={language}
            label="Language"
            onChange={(e) => onLanguageChange(e.target.value)}
          >
            {LANGUAGES.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.75 }}>
        Goal
      </Typography>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {INTENTS.map((item) => (
          <Chip
            key={item.value}
            label={item.label}
            clickable
            color={intent === item.value ? 'primary' : 'default'}
            variant={intent === item.value ? 'filled' : 'outlined'}
            onClick={() => onIntentChange(intent === item.value ? '' : item.value)}
          />
        ))}
      </Stack>

      {hasCustomStyle && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Using your style ·{' '}
          <Link component="button" type="button" variant="caption" onClick={onEditStyle}>
            Edit
          </Link>
        </Typography>
      )}
    </Box>
  );
}
