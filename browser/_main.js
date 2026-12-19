// React loaded dynamically after node_env so env.NODE_ENV production is set
import 'lif-kernel/node_env';
await import('./main.tsx');

