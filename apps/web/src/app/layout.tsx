import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import './global.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Voxel Lab - AI 3D Voxel Model Generator',
  description: 'Generate 3D Voxel Models & Blockbench (.bbmodel) assets from text prompts or 2D sprites using Gemini Image AI & Three.js.',
  icons: {
    icon: '/favicon.png',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
