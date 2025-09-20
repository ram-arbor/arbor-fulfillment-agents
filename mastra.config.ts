export default {
  server: {
    port: 4000,
  },
  build: {
    define: {
      global: 'globalThis',
    },
    external: ['crypto'],
  },
};