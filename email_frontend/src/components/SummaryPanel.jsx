import { Box, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

export default function SummaryPanel({ panelRef, summaryResult, onClose }) {
  if (!summaryResult) return null;

  return (
    <Paper ref={panelRef} variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
        <Typography variant="h6" component="h2">
          Summary
        </Typography>
        <Tooltip title="Dismiss summary">
          <IconButton aria-label="Dismiss summary" size="small" onClick={onClose}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      <Typography variant="body2" sx={{ mb: summaryResult.actionItems?.length ? 1 : 0 }}>
        {summaryResult.summary}
      </Typography>
      {summaryResult.actionItems?.length > 0 && (
        <>
          <Typography variant="subtitle2" gutterBottom>
            Action items
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {summaryResult.actionItems.map((item, idx) => (
              <li key={idx}>
                <Typography variant="body2">{item}</Typography>
              </li>
            ))}
          </Box>
        </>
      )}
    </Paper>
  );
}
