import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Discovery from '../../screens/discovery';
export default function Game() { const { id } = useLocalSearchParams<{ id: string }>(); return <Discovery key={id} gameId={id} />; }
