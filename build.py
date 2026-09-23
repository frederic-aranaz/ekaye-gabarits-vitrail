"""Construit EKAYE Gabarits Vitrail à partir de src/.
   index.html                  -> version autonome (portail, GitHub, ouverture directe dans le navigateur)
   dist/gabarits-vitrail.html  -> version claude.ai (artifact : sans <html>/<head>, le cadre les ajoute)
Usage : python build.py"""
import json, os
here = os.path.dirname(os.path.abspath(__file__))
p = lambda *x: os.path.join(here, *x)
t = open(p('src', 'app.html'), encoding='utf-8').read()
core = open(p('src', 'core.js'), encoding='utf-8').read()
font = open(p('src', 'font.json'), encoding='utf-8').read()
sample = json.dumps(open(p('src', 'exemple.dxf'), encoding='utf-8').read())
t = t.replace('/*CORE*/', core, 1).replace('/*FONT*/', font, 1).replace('/*SAMPLE*/', sample, 1)
assert t.count('</script') == 3, 'le code embarqué ne doit pas contenir </script'
os.makedirs(p('dist'), exist_ok=True)
open(p('dist', 'gabarits-vitrail.html'), 'w', encoding='utf-8').write(t)
i = t.index('<div class="app">')
doc = ('<!doctype html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n'
       '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
       + t[:i] + '</head>\n<body>\n' + t[i:] + '</body>\n</html>\n')
open(p('index.html'), 'w', encoding='utf-8').write(doc)
print('ok : index.html', len(doc), 'octets ; dist/gabarits-vitrail.html', len(t), 'octets')
