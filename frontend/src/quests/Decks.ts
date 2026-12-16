import {arts} from './Arts'
import {data} from './Data'
import {ops} from './Ops'
import {tech} from './Tech'
import type {Deck} from './Core'

export const decks:Deck={...arts,...data,...ops,...tech}
