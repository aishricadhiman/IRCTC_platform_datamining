import './env.js';
import forecastRouter from '../../../02-forecasting-model/src/forecast.routes.js';
import { registerObservationSubscriptions } from '../../../02-forecasting-model/src/observations.js';
import { loadLatestModel, registerPredictorSubscriptions } from '../../../02-forecasting-model/src/predictor.js';
import { startService } from '../createService.js';

// Forecast service: the waitlist model's API, the real outcomes it learns from,
// and retraining (which publishes the new model to every service).
await startService('forecast-service', {
  routes: [['/api/forecast', forecastRouter]],
  subscriptions: [registerObservationSubscriptions, registerPredictorSubscriptions],
  onStart: loadLatestModel,
});
