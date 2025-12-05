// templates.js - Sistema básico de templates (mejorado)
const fs = require('fs').promises;
const path = require('path');

class TemplateEngine {
  constructor(viewsPath = './views') {
    this.viewsPath = viewsPath;
    this.cache = new Map();
  }

  // helper para leer y cachear archivos
  async _load(filePath) {
    if (!this.cache.has(filePath)) {
      try {
        const content = await fs.readFile(filePath, 'utf8');
        this.cache.set(filePath, content);
      } catch (error) {
        throw new Error(`Template ${filePath} no encontrado: ${error.message}`);
      }
    }
    return this.cache.get(filePath);
  }

  // obtiene valor con dot notation y soporte para ".length"
  _getValue(contextData, expr, loopMeta = {}) {
    if (!expr) return '';
    // soporte @key y this
    if (expr === '@key') return loopMeta.key !== undefined ? loopMeta.key : '';
    if (expr === 'this') return loopMeta.value !== undefined ? loopMeta.value : '';

    const parts = expr.split('.');
    let current = contextData;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p === 'length' && (Array.isArray(current) || typeof current === 'string')) {
        current = current.length;
        continue;
      }
      if (current == null) return '';
      current = current[p];
    }
    return current === undefined || current === null ? '' : current;
  }

  // Render principal
  async render(templateName, data = {}) {
    const tplPath = path.join(this.viewsPath, `${templateName}.html`);
    let template = await this._load(tplPath);

    // procesar bloques if: {{#if expr}}...{{/if}}
    template = template.replace(/\{\{#if\s+([@.\w]+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (m, expr, inner) => {
      const val = this._getValue(data, expr);
      return val ? inner : '';
    });

    // procesar each: {{#each items}} ... {{/each}}
    template = template.replace(/\{\{#each\s+([@.\w]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (m, arrayName, innerTpl) => {
      const target = this._getValue(data, arrayName);
      const results = [];

      if (Array.isArray(target)) {
        for (const item of target) {
          let instance = innerTpl;
          instance = instance.replace(/\{\{\{?\s*([@.\w]+)\s*\}?\}\}/g, (mm, key) => {
            // when inside array, key may be property of item
            if (key === 'this') return item;
            // dot notation on item: e.g. producto.nombre
            if (key.includes('.')) {
              const [root, ...rest] = key.split('.');
              if (root === 'this') {
                let cur = item;
                for (const r of rest) {
                  cur = (cur == null) ? '' : cur[r];
                }
                return cur === undefined ? '' : cur;
              }
            }
            return item[key] !== undefined ? item[key] : '';
          });
          results.push(instance);
        }
      } else if (target && typeof target === 'object') {
        for (const key of Object.keys(target)) {
          const value = target[key];
          let instance = innerTpl;
          instance = instance.replace(/\{\{\{?\s*([@.\w]+)\s*\}?\}\}/g, (mm, k) => {
            if (k === '@key') return key;
            if (k === 'this') return value;
            // allow nested access like this.prop
            if (k.startsWith('this.')) {
              const pathParts = k.replace(/^this\./, '').split('.');
              let cur = value;
              for (const p of pathParts) {
                cur = (cur == null) ? '' : cur[p];
              }
              return cur === undefined ? '' : cur;
            }
            return value && value[k] !== undefined ? value[k] : '';
          });
          results.push(instance);
        }
      }

      return results.join('');
    });

    // Reemplazo general de variables con soporte dot notation y triple mustache
    template = template.replace(/\{\{\{?\s*([@.\w]+)\s*\}?\}\}/g, (m, key) => {
      // buscar en data: soporta expresiones con punto
      const val = this._getValue(data, key);
      return val;
    });

    // Si existe layout (views/layout.html), envolver contenido en él:
    const layoutPath = path.join(this.viewsPath, 'layout.html');
    try {
      const layout = await this._load(layoutPath);
      // el contenido principal del template (suponiendo es el body parcial) lo inyectamos en {{{content}}}
      const full = layout.replace(/\{\{\{\s*content\s*\}\}\}|\{\{\s*content\s*\}\}/g, template);

      // y además reemplazamos variables en layout con la misma lógica
      const final = full.replace(/\{\{\{?\s*([@.\w]+)\s*\}?\}\}/g, (m, key) => {
        const val = this._getValue(data, key);
        return val;
      });

      return final;
    } catch (err) {
      // si no hay layout, devolvemos el template ya procesado
      return template;
    }
  }

  clearCache() {
    this.cache.clear();
  }
}

module.exports = TemplateEngine;
