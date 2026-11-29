import * as THREE from 'three';
import { CROW_SWOOP, CrowSwoop } from '../systems/crow-swoop';
import { createCourtyardCrowModels } from './crow-model';

export function buildCourtyardFlock() {
  const root = new THREE.Group();
  root.name = 'courtyard-flock';
  root.userData['translates'] = 'flock';
  const swoop = new CrowSwoop();
  const models = createCourtyardCrowModels();
  const birds = CROW_SWOOP.orbit.flights.map((flight, index) => {
    const bird = models.create();
    bird.root.name = `scenic-crow-${index}`;
    bird.root.scale.setScalar(flight.scale);
    root.add(bird.root);
    return bird;
  });

  const render = (time: number): void => {
    birds.forEach((bird, index) => {
      const pose = swoop.pose(time, index);
      bird.root.position.set(...pose.position);
      bird.root.rotation.set(pose.pitch, pose.yaw, pose.bank, 'YXZ');
      bird.pose(pose.flap, pose.tuck, pose.reach);
    });
  };
  render(0);
  return {
    root,
    swoop,
    render,
    dispose() {
      root.removeFromParent();
      models.dispose();
    },
  };
}
