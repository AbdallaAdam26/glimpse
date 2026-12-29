import { fields, type Colors, type Theme } from './palette'

type StartingPoint = { name: string; colors: Partial<Colors> }

export const startingPoints: Record<Theme, StartingPoint[]> = {
  dark: [
    { name: 'Midnight', colors: {} },
    {
      name: 'Graphite',
      colors: {
        bg: '#1b1b1e', panel: '#232327', ink: '#e3e2e6', dim: '#aaa9b2', line: '#39393f',
        accent: '#bdcbe5', selection: '#414658',
        keyword: '#cabada', function: '#b6caeb', variable: '#e3e2e6', property: '#cccbd4',
        type: '#c4c1ee', string: '#e4c6a9', number: '#e1b4b0', comment: '#aaa9b2',
        operator: '#c2c1cb', constant: '#e0b8ce',
        diagramBg: '#17171a', nodeBg: '#30323a', nodeLabel: '#dedfea', connector: '#92929e', activePath: '#bdcbe5',
      },
    },
    {
      name: 'Ink Blue',
      colors: {
        bg: '#101928', panel: '#162135', ink: '#dce5f4', dim: '#9cacc4', line: '#293b55',
        accent: '#9cc9ff', selection: '#2d476b',
        keyword: '#bdacf5', function: '#92c9ff', variable: '#dce5f4', property: '#bacbec',
        type: '#a4b7ff', string: '#edc59d', number: '#ecaba8', comment: '#9cacc4',
        operator: '#b3c5de', constant: '#e1afda',
        diagramBg: '#0d1625', nodeBg: '#223655', nodeLabel: '#dce5f4', connector: '#829abb', activePath: '#9cc9ff',
      },
    },
  ],
  light: [
    { name: 'Porcelain', colors: {} },
    {
      name: 'Warm Paper',
      colors: {
        bg: '#fbf6ed', panel: '#f3ece0', ink: '#322c28', dim: '#695f56', line: '#ded4c5',
        accent: '#78462d', selection: '#e7d5ba',
        keyword: '#774564', function: '#3c5279', variable: '#322c28', property: '#594542',
        type: '#604c7b', string: '#88421f', number: '#933e42', comment: '#706459',
        operator: '#554e49', constant: '#81445a',
        diagramBg: '#f8f1e6', nodeBg: '#ecdfcd', nodeLabel: '#573c2e', connector: '#89776a', activePath: '#78462d',
      },
    },
    {
      name: 'Silver Mist',
      colors: {
        bg: '#f1f4f8', panel: '#e8edf4', ink: '#232d3d', dim: '#535f72', line: '#d0d8e3',
        accent: '#30538a', selection: '#c7d7ed',
        keyword: '#65458c', function: '#244f89', variable: '#232d3d', property: '#3a4d6b',
        type: '#464e8a', string: '#844822', number: '#923d52', comment: '#59677d',
        operator: '#444f61', constant: '#813c6a',
        diagramBg: '#edf1f7', nodeBg: '#dce5f2', nodeLabel: '#293f63', connector: '#697992', activePath: '#30538a',
      },
    },
  ],
}

export function startingPoint(theme: Theme, values: Partial<Colors>) {
  return startingPoints[theme].find(({ colors }) =>
    fields.every(key => colors[key]?.toLowerCase() === values[key]?.toLowerCase()))
}
