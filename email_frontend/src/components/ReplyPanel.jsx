import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { REFINE_ACTIONS } from '../constants';
import { findPlaceholders, formatPlaceholderNotice } from '../placeholders';

export default function ReplyPanel({
  panelRef,
  generatedReply,
  displayedReply,
  onReplyChange,
  isStreaming,
  refining,
  slowResponse,
  loadingOptions,
  replyOptions,
  onSelectOption,
  onBackFromOptions,
  canGenerate,
  onCopy,
  onRegenerate,
  onRefine,
  customMode,
  onToggleCustomMode,
  customInstruction,
  onCustomInstructionChange,
  replyError,
  outOfScopeMessage,
  onRetryReply,
}) {
  const showEmpty = !displayedReply && !isStreaming && !loadingOptions && !replyOptions;
  const placeholders =
    generatedReply && !isStreaming && !loadingOptions && !replyOptions
      ? findPlaceholders(displayedReply)
      : [];
  const placeholderNotice = formatPlaceholderNotice(placeholders);

  return (
    <Paper
      ref={panelRef}
      variant="outlined"
      sx={{
        flex: 1,
        minHeight: { xs: 280, md: 0 },
        p: 2.5,
        display: 'flex',
        flexDirection: 'column',
        overflow: { md: 'auto' },
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
        <Typography variant="h6" component="h2">
          Reply
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          {replyOptions && !loadingOptions && (
            <Button size="small" variant="text" onClick={onBackFromOptions}>
              Back
            </Button>
          )}
          {isStreaming && (
            <Box
              component="span"
              aria-label="Streaming response"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                color: 'primary.main',
                fontSize: '0.8rem',
                fontWeight: 500,
                '@keyframes blinkCursor': {
                  '0%, 100%': { opacity: 1 },
                  '50%': { opacity: 0 },
                },
                '& .typing-cursor': {
                  display: 'inline-block',
                  width: '2px',
                  height: '1em',
                  bgcolor: 'primary.main',
                  animation: 'blinkCursor 1s steps(1) infinite',
                  '@media (prefers-reduced-motion: reduce)': {
                    animation: 'none',
                  },
                },
              }}
            >
              Streaming
              <span className="typing-cursor" aria-hidden="true" />
            </Box>
          )}
        </Stack>
      </Stack>

      <Box
        aria-live="polite"
        sx={{
          position: 'relative',
          flex: 1,
          minHeight: { xs: 200, md: 0 },
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {slowResponse && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Waking up the server. This can take up to a minute.
          </Typography>
        )}
        {loadingOptions ? (
          <Stack
            alignItems="center"
            justifyContent="center"
            spacing={1.5}
            sx={{ flex: 1, minHeight: 200 }}
          >
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">
              Generating three options...
            </Typography>
          </Stack>
        ) : Array.isArray(replyOptions) ? (
          <Stack spacing={1.5}>
            {replyOptions.map((optionText, idx) => (
              <Paper key={idx} variant="outlined" sx={{ p: 2 }}>
                <Typography variant="subtitle2" gutterBottom>
                  Option {idx + 1}
                </Typography>
                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mb: 1.5 }}>
                  {optionText}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => onSelectOption(optionText)}
                >
                  Use this
                </Button>
              </Paper>
            ))}
          </Stack>
        ) : (
          <>
            <TextField
              fullWidth
              multiline
              minRows={6}
              variant="outlined"
              value={displayedReply}
              onChange={(e) => onReplyChange(e.target.value)}
              inputProps={{ 'aria-label': 'Reply', readOnly: refining }}
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                '& .MuiInputBase-root': {
                  flex: 1,
                  alignItems: 'flex-start',
                },
                '& textarea': {
                  height: '100% !important',
                  overflow: 'auto !important',
                },
              }}
            />
            {showEmpty && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'none',
                  textAlign: 'center',
                  px: 2,
                }}
              >
                Your reply will appear here.
              </Typography>
            )}
          </>
        )}
      </Box>

      {outOfScopeMessage && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {outOfScopeMessage}
        </Alert>
      )}

      {replyError && (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          action={
            onRetryReply ? (
              <Button color="inherit" size="small" onClick={onRetryReply}>
                Retry
              </Button>
            ) : null
          }
        >
          {replyError}
        </Alert>
      )}

      {generatedReply && !loadingOptions && !replyOptions && (
        <>
          {placeholderNotice && !isStreaming && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              {placeholderNotice}
            </Typography>
          )}
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.5 }}>
            <Typography variant="caption" color="text.secondary">
              {displayedReply.length} characters
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              <Tooltip title="Copy reply">
                <span>
                  <IconButton
                    aria-label="Copy reply"
                    onClick={onCopy}
                    disabled={isStreaming}
                    size="small"
                  >
                    <ContentCopyIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Button
                variant="outlined"
                size="small"
                onClick={onRegenerate}
                disabled={!canGenerate || isStreaming}
              >
                Regenerate
              </Button>
            </Stack>
          </Stack>

          <Box sx={{ mt: 1.5 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {REFINE_ACTIONS.map((item) => (
                <Button
                  key={item.value}
                  size="small"
                  variant={item.value === 'custom' && customMode ? 'contained' : 'outlined'}
                  disabled={isStreaming}
                  onClick={() => {
                    if (item.value === 'custom') {
                      onToggleCustomMode();
                    } else {
                      onRefine(item.value);
                    }
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Stack>
            {customMode && (
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                <TextField
                  size="small"
                  fullWidth
                  label="Custom instruction"
                  placeholder="Mention the Friday deadline"
                  value={customInstruction}
                  onChange={(e) => onCustomInstructionChange(e.target.value)}
                />
                <Button
                  variant="contained"
                  size="small"
                  disabled={!customInstruction.trim() || isStreaming}
                  onClick={() => onRefine('custom')}
                >
                  Apply
                </Button>
              </Stack>
            )}
          </Box>
        </>
      )}
    </Paper>
  );
}
