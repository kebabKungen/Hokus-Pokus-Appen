import type { Metadata, Viewport } from 'next';
import { BRAND } from '@hpq/brand';
import { cssVariables, darkColors, lightColors } from '@hpq/ui';
import { AuthProvider } from '@/lib/auth';
import './globals.css';

export const metadata: Metadata = {
  title: { default: BRAND.appName, template: `%s · ${BRAND.appName}` },
  description: BRAND.tagline,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: lightColors.bg },
    { media: '(prefers-color-scheme: dark)', color: darkColors.bg },
  ],
};

const themeCss = `
:root { ${cssVariables(lightColors)} color-scheme: light; }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) { ${cssVariables(darkColors)} color-scheme: dark; } }
:root[data-theme='dark'] { ${cssVariables(darkColors)} color-scheme: dark; }
`;

// Sätter vald tema innan första renderingen (undviker blink).
// Eget utseende (issue #7) ligger som färdiga CSS-variabler i localStorage (se lib/appearance.ts).
const themeScript = `try{var t=localStorage.getItem('hpq.theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;var a=localStorage.getItem('hpq.appearanceCss');if(a)document.documentElement.style.cssText=a}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sv" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
