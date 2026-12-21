import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreferencesService } from './core/preferences/preferences.service';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    // Instancie le service de préférences dès le démarrage pour appliquer thème/couleur à la lecture.
    provideAppInitializer(() => { inject(PreferencesService); }),
    provideHttpClient(withInterceptors([authInterceptor]))
  ]
};
