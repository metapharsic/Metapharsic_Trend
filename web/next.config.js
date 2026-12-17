/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["tesseract.js", "pdf-parse", "pdfjs-dist", "sharp"],
  },
};

module.exports = nextConfig;
