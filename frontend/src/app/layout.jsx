import './globals.css';
import './toolbar.css';
import { AppProvider } from '@/context/AppContext';
import AppLayout from '@/components/layout/AppLayout';

export const metadata = {
  title: 'RADISTER - MTs Al Amiriyyah',
  description: 'Aplikasi Raport Sumatif Tengah Semester (STS) Terpadu MTs Al Amiriyyah Blokagung',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <link rel="icon" type="image/png" href="/logo/Ikon Dokumen Pendidikan Berpita Orbital.png" />
        <link rel="stylesheet" href="/vendor/fontawesome/css/all.min.css" />
      </head>
      <body>
        <AppProvider>
          <AppLayout>
            {children}
          </AppLayout>
        </AppProvider>
      </body>
    </html>
  );
}
