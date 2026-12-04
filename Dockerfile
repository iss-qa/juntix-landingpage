# Landing estática servida por nginx com config VERSIONADA (nginx.conf).
# No EasyPanel, o serviço juntixsite precisa estar com Build = Dockerfile
# (com Nixpacks este arquivo é ignorado e o nginx.conf não vale).
FROM nginx:1.27-alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/juntix-lp.conf
COPY . /usr/share/nginx/html/
# nginx.conf precisa estar no contexto do build, mas não na pasta pública.
RUN rm -f /usr/share/nginx/html/nginx.conf
EXPOSE 80
