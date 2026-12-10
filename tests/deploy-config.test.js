/*
 * 部署编排配置单元测试：确保 8080 不对外、静态页面由 Nginx 托管、
 * SQLite 数据落卷、迁移目录与生产依赖被打进镜像。
 * 运行：node tests/deploy-config.test.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(label, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (extra ? '  -> ' + extra : '')); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function compose() {
  const py = 'import json,sys,yaml; print(json.dumps(yaml.safe_load(open(sys.argv[1],encoding="utf-8"))))';
  return JSON.parse(execFileSync('python', ['-c', py, path.join(ROOT, 'docker-compose.yml')], { encoding: 'utf8' }));
}

console.log('\n=== 部署编排配置单元测试 ===\n');

const cfg = compose();
const services = cfg.services || {};
ok('根级 compose 存在', !!cfg.services);
ok('api 服务在编排中', !!services.api);
ok('nginx 服务在编排中', !!services.nginx);
ok('不启动 postgres/redis/worker 占位服务', !services.postgres && !services.db && !services.redis && !services.worker);
ok('api 不映射宿主机端口（8080 不对外）', !services.api.ports || services.api.ports.length === 0,
  JSON.stringify(services.api.ports));
ok('只有 nginx 暴露公网入口', !!services.nginx.ports && services.nginx.ports.length === 2);
ok('HTTP 8000 保持可用', (services.nginx.ports || []).some(p => /:80$/.test(String(p))));
ok('HTTPS 443 已映射', (services.nginx.ports || []).some(p => /:443$/.test(String(p))));
ok('证书目录挂载进 nginx', (services.nginx.volumes || []).some(v => /letsencrypt/.test(String(v))));
ok('API 使用容器内 SQLite 数据卷', /\/data\/wordpal\.db/.test(String(services.api.environment.DATABASE_URL || '')));
ok('SQLite 数据目录挂载为卷', (services.api.volumes || []).some(v => /wordpal-data:\/data/.test(String(v))));
ok('compose 声明数据卷', Object.prototype.hasOwnProperty.call(cfg.volumes || {}, 'wordpal-data'));
ok('SMTP 代理可经 host-gateway 访问宿主机', (services.api.extra_hosts || []).some(h => /host\.docker\.internal:host-gateway/.test(String(h))));

const nginx = read('nginx.conf') + '\n' + read('nginx-locations.conf');
ok('Nginx 反代 /api/ 到 api 容器', /location\s+\/api\//.test(nginx) && /proxy_pass\s+http:\/\/api:8000;/.test(nginx));
ok('Nginx 监听 443 并加载证书', /listen\s+443\s+ssl/.test(nginx) && /ssl_certificate/.test(nginx));
ok('locations 文件放在 snippets 而非 conf.d（避免顶层加载报错）',
  /\/etc\/nginx\/snippets\/wordpal-locations\.conf/.test(nginx) &&
  !/\/etc\/nginx\/conf\.d\/wordpal-locations\.conf/.test(read('docker-compose.yml')));
ok('Nginx 托管学习端静态页', /location\s+\/\s*\{[\s\S]*?root\s+\/srv\/wordpal\/web;/.test(nginx));
ok('Nginx 托管管理端静态页', /location\s+\^~\s+\/admin\//.test(nginx) && /alias\s+\/srv\/wordpal\/admin\//.test(nginx));
ok('Nginx 托管用户管理端静态页', /location\s+\^~\s+\/user\//.test(nginx) && /alias\s+\/srv\/wordpal\/user-admin\//.test(nginx));

const dockerfile = read('backend/Dockerfile');
ok('生产镜像不安装测试依赖', !/pip install[^\n]*(pytest|httpx)/.test(dockerfile));
ok('aiosqlite 由项目依赖统一安装（Dockerfile 不额外装测试依赖）', !/pip install[^\n]*aiosqlite/.test(dockerfile));
ok('构建可注入 pip 镜像源（国内服务器加速）', /ARG PIP_INDEX_URL/.test(dockerfile) && /--index-url/.test(dockerfile));
ok('迁移目录随 app 一起复制', /COPY\s+app\/\s+\.\/app\//.test(dockerfile));
ok('镜像入口先迁移再启动', /alembic upgrade head\s*&&\s*uvicorn/.test(dockerfile));

const pyproject = read('backend/pyproject.toml');
const depsStart = pyproject.indexOf('dependencies = [');
const deps = pyproject.slice(depsStart, pyproject.indexOf('\n]', depsStart));
ok('aiosqlite 进入生产依赖', /aiosqlite/.test(deps));

const versions = fs.readdirSync(path.join(ROOT, 'backend', 'app', 'db', 'migrations', 'versions'))
  .filter(f => f.endsWith('.py') && !f.startsWith('__'));
ok('Alembic 迁移版本存在', versions.length > 0, 'count=' + versions.length);

const envExample = read('backend/.env.example');
ok('示例环境文件给出生产密钥占位', /SECRET_KEY=.*change/i.test(envExample));
ok('示例环境文件提示部署数据库地址', /DATABASE_URL=/.test(envExample));

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
