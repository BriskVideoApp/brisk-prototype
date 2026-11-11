import {build} from '/workspace/brisk-prototype/node_modules/vite/dist/node/index.js';
await build({configFile:false,root:'/tmp/brisk-ui-browser-fixture',resolve:{alias:[
{find:'@',replacement:'/workspace/brisk-prototype/src'},
{find:/^react$/,replacement:'/workspace/brisk-prototype/node_modules/react/index.js'},
{find:/^react\/(.*)/,replacement:'/workspace/brisk-prototype/node_modules/react/$1'},
{find:/^react-dom\/(.*)/,replacement:'/workspace/brisk-prototype/node_modules/react-dom/$1'},
{find:/^react-dom$/,replacement:'/workspace/brisk-prototype/node_modules/react-dom/index.js'}]},
oxc:{jsx:{runtime:'automatic'}},build:{outDir:'/tmp/brisk-ui-browser-output',minify:false},logLevel:'warn'});
