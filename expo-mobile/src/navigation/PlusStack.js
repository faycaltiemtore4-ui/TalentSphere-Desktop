import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import MoreScreen from '../features/auth/screens/MoreScreen';
import ModulesScreen from '../features/modules/screens/ModulesScreen';
import UtilisateursScreen from '../features/utilisateurs/screens/UtilisateursScreen';
import EmployesScreen from '../features/employes/screens/EmployesScreen';
import RapportsScreen from '../features/rapports/screens/RapportsScreen';
import NotificationsScreen from '../features/notifications/screens/NotificationsScreen';

const Stack = createNativeStackNavigator();

export default function PlusStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="PlusHome" component={MoreScreen} options={{ title: 'Plus' }} />
      <Stack.Screen
        name="Modules"
        component={ModulesScreen}
        options={{ title: 'Modules des entreprises' }}
      />
      <Stack.Screen
        name="Utilisateurs"
        component={UtilisateursScreen}
        options={{ title: 'Utilisateurs & Permissions' }}
      />
      <Stack.Screen
        name="Employes"
        component={EmployesScreen}
        options={{ title: 'Employés, Horaires & Jours fériés' }}
      />
      <Stack.Screen
        name="Rapports"
        component={RapportsScreen}
        options={{ title: 'Rapports & Exports' }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ title: 'Notifications & Alertes' }}
      />
    </Stack.Navigator>
  );
}
