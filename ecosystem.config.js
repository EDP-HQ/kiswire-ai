module.exports = {
  apps: [
    {
      name: 'papa-api',
      cwd: './apps/api',
      script: 'npm',
      args: 'start',
      env: {
        PORT: 9000,
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://papa_admin:papa_secret_pass@localhost:5432/papa_operations'
      }
    },
    {
      name: 'papa-web',
      cwd: './apps/web',
      script: 'npm',
      args: 'start',
      env: {
        PORT: 4000,
        NODE_ENV: 'production'
      }
    },
    {
      name: 'papa-ai-worker',
      cwd: './apps/ai-agent',
      script: './venv/bin/python',
      args: 'app/collector.py',
      env: {
        DATABASE_URL: 'postgresql://papa_admin:papa_secret_pass@localhost:5432/papa_operations',
        OLLAMA_BASE_URL: 'http://localhost:11434',
        DEFAULT_LLM_MODEL: 'qwen3:4b-instruct',
        PLANT_ID: 'KLG-01'
      }
    }
  ]
};
