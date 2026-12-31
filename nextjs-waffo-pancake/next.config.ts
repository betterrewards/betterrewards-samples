import type { NextConfig } from "next";

const config: NextConfig = {
  // This folder is its own npm project; do not look for a lockfile further up.
  turbopack: { root: import.meta.dirname },
};

export default config;
