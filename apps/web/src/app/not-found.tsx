'use client';

import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 text-center">
      <div className="bg-white border border-gray-200 rounded-2xl p-8 shadow-sm max-w-md w-full flex flex-col items-center gap-4">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center font-bold text-2xl">
          404
        </div>
        <h1 className="text-xl font-semibold text-gray-900">Page Not Found</h1>
        <p className="text-sm text-gray-500">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="mt-2 w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 px-4 rounded-lg transition-all text-sm shadow-none"
        >
          Return to Voxel Lab
        </Link>
      </div>
    </div>
  );
}
