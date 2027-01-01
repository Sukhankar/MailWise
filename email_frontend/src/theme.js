import { createTheme } from '@mui/material/styles';

export const THEME_STORAGE_KEY = 'mailwise-theme';

export function getInitialThemeMode() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function getAppTheme(mode) {
  const isDark = mode === 'dark';
  return createTheme({
    palette: {
      mode,
      primary: {
        main: isDark ? '#90caf9' : '#1565c0',
        contrastText: isDark ? '#0b1929' : '#ffffff',
      },
      background: {
        default: isDark ? '#0f1419' : '#f6f8fa',
        paper: isDark ? '#161d24' : '#ffffff',
      },
      text: {
        primary: isDark ? '#f0f4f8' : '#111827',
        secondary: isDark ? '#b0bec5' : '#4b5563',
      },
    },
    spacing: 8,
    shape: {
      borderRadius: 10,
    },
    typography: {
      fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
      h5: {
        fontWeight: 700,
      },
      h6: {
        fontWeight: 600,
      },
      button: {
        textTransform: 'none',
        fontWeight: 500,
      },
    },
    components: {
      MuiButtonBase: {
        styleOverrides: {
          root: {
            '&:focus-visible': {
              outline: `2px solid ${isDark ? '#90caf9' : '#1565c0'}`,
              outlineOffset: '2px',
            },
          },
        },
      },
    },
  });
}
