/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        /* Surfaces: canvas → panel → raised → overlay */
        canvas: '#F8F5ED',
        panel: '#FFFDF7',
        raised: '#F2EEE2',
        overlay: '#FFFEFB',
        line: {
          DEFAULT: '#E3DCCB',
          soft: '#EDE7D9',
        },
        /* Type */
        ivory: '#172923', // legacy alias kept for compatibility
        ink: '#172923',
        muted: '#5B6A61',
        tertiary: '#5F7065',
        // Deprecated: resolves to accessible tertiary text so existing
        // `text-faint` usages stay readable. Migrate to `tertiary` per page.
        faint: '#5F7065',
        /* Brand */
        forest: {
          DEFAULT: '#174C3C',
          400: '#1F6350',
          500: '#174C3C',
          600: '#103A2D',
          soft: '#E4EDE6',
        },
        ember: {
          DEFAULT: '#E97962',
          400: '#EE8C77',
          500: '#E97962',
          600: '#A94833', // accessible coral text + accent hover
          950: '#2B1511', // dark ink used on solid coral controls
          soft: '#FBEAE5',
        },
        // Muted Sage surface. Unifies the old CSS `--sage` (#DCE8D8) with
        // Tailwind's former forest-valued `sage` key (see NotificationCenter).
        sage: '#DCE8D8',
        brass: {
          DEFAULT: '#8A5A10', // accessible warning text
          400: '#E9A83A', // Warm Amber surface/indicator
        },
        clay: {
          DEFAULT: '#B4472F', // accessible error text
          400: '#C9573D',
        },
        dust: {
          DEFAULT: '#2F6B7A', // accessible informational text
          400: '#3B8394',
        },
        /* Semantic aliases */
        primary: {
          DEFAULT: '#174C3C',
          hover: '#103A2D',
        },
        success: {
          DEFAULT: '#174C3C',
          soft: '#E4EDE6',
        },
        warning: {
          DEFAULT: '#8A5A10',
          soft: '#FBF1DC',
          accent: '#E9A83A',
        },
        error: {
          DEFAULT: '#B4472F',
          soft: '#FBEAE5',
        },
        information: {
          DEFAULT: '#2F6B7A',
          soft: '#E8F1F3',
        },
        /* Legacy aliases kept on-palette */
        secondary: '#103A2D',
        accent: '#E97962',
        cream: '#F8F5ED',
      },
      fontFamily: {
        sans: ['Inter', '"Avenir Next"', 'Avenir', '"Segoe UI"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Fraunces', '"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', 'Georgia', 'serif'],
      },
      fontSize: {
        // Shared typography roles. Avoid one-off heading sizes in new work.
        display: ['4.5rem', { lineHeight: '1.02', letterSpacing: '-0.022em' }],
        'display-mobile': ['2.75rem', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        'page-title': ['2.5rem', { lineHeight: '1.08', letterSpacing: '-0.02em' }],
        'page-title-mobile': ['2.25rem', { lineHeight: '1.1', letterSpacing: '-0.018em' }],
        'section-title': ['2rem', { lineHeight: '1.15', letterSpacing: '-0.015em' }],
        'section-title-sm': ['1.75rem', { lineHeight: '1.18', letterSpacing: '-0.012em' }],
        'section-title-mobile': ['1.5rem', { lineHeight: '1.2', letterSpacing: '-0.012em' }],
        'card-title': ['1.375rem', { lineHeight: '1.25', letterSpacing: '-0.01em' }],
        'card-title-mobile': ['1.125rem', { lineHeight: '1.3' }],
        eyebrow: ['0.75rem', { lineHeight: '1rem', letterSpacing: '0.16em' }],
        meta: ['0.8125rem', { lineHeight: '1.25rem' }],
      },
      // Spacing uses Tailwind's default 4px-based scale:
      // 1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64, 20=80, 24=96px.
      borderRadius: {
        small: '0.375rem', // 6px
        control: '0.5rem', // 8px
        'control-lg': '0.625rem', // 10px
        card: '0.9rem', // ~14.4px, within 14–16px
        sheet: '1.25rem', // 20px
        'sheet-lg': '1.5rem', // 24px
      },
      boxShadow: {
        // Restrained hierarchy: static card → interactive lift → overlay.
        soft: '0 1px 2px rgba(23, 41, 35, 0.05), 0 12px 30px -24px rgba(23, 41, 35, 0.3)',
        lift: '0 18px 40px -26px rgba(23, 41, 35, 0.4)',
        overlay: '0 28px 64px -28px rgba(23, 41, 35, 0.45), 0 4px 12px -6px rgba(23, 41, 35, 0.12)',
        panel: '0 24px 48px -34px rgba(23, 41, 35, 0.35)', // legacy alias
      },
      zIndex: {
        navigation: '50',
        drawer: '70',
        overlay: '100',
        skip: '120',
      },
      transitionDuration: {
        micro: '150ms',
        overlay: '220ms',
        route: '320ms',
        editorial: '600ms',
      },
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0, 0, 1)',
        editorial: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'drawer-in': {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.6s cubic-bezier(0.22, 1, 0.36, 1) both',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        'drawer-in': 'drawer-in 0.22s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
