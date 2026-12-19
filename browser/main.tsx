import React from 'react';
import {render} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {html_favicon_set} from 'lif-kernel/util';
import style from './style.css' with {type: 'css'};
import App from './app.jsx';
html_favicon_set(import.meta.resolve('./lif_node.png'));
document.adoptedStyleSheets.push(style);
// start app
let _root = document.body.appendChild(document.createElement('div'));
let root = createRoot(_root);
root.render(<App />);
