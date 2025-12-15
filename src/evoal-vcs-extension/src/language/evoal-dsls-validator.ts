import { type Reference, type ValidationAcceptor, type ValidationChecks } from 'langium';
import { isAddOrSubtractExpression, isAndExpression, isBooleanLiteral, isCall, isComparisonExpression, 
    isInstance, isIntegerLiteral, isList, isMultiplyDivideModuloExpression, 
    isNotExpression, isOrExpression, isParantheses, isPowerOfExpression, isRealLiteral, 
    isSelfReference, isStringLiteral, isUnaryAddOrSubtractExpression, 
    isXorExpression, type Attribute, type AttributeDefinition, 
    type EvoalDSLsAstType, type Instance,  
    ClassDefinition,
    DefinitionReference,
    isTypeDefinitionReference,
    isDataType} from './generated/ast.js';
import type { EvoalDSLsServices } from './evoal-dsls-module.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: EvoalDSLsServices) {
    const registry = services.validation.ValidationRegistry;
    //const validator = services.validation.EvoalDSLsValidator;
    const checks: ValidationChecks<EvoalDSLsAstType> = {
        //Instance : validator.checkInstanceAttributeDefinitions,
        //Attribute: validator.checkAttributeType
    };
    registry.register(checks);
}

/**
 * Implementation of custom validations.
 */
export class EvoalDSLsValidator {

    //TODO type checking for attributes values (instance type safety, integer, string, etc)
    checkAttributeType(attr: Attribute, accept: ValidationAcceptor): void {
        const def = attr.definition?.ref;
        const value = attr.value;
        console.log("SAY SOMETHING")
    
        if (!def || !value || !def.type) return;
    
        const expectedType = def.type;
        const actualType:{ type: string, expression: any } = this.getExpressionType(value);

        if (expectedType.$type != actualType.type) {
            accept('error',
                `Expected ${expectedType.$type} but found ${actualType}`,
                { node: attr, property: 'value' }
            );
        }

        if (expectedType.$type=="DefinitionReference") {
            let exp_instance_type:DefinitionReference = expectedType as DefinitionReference;
            //let act_instance_type:DefinitionReference = actualType.expression as DefinitionReference;
            console.log(exp_instance_type.definition.$nodeDescription?.name);
            //const exp_instance_name:string | undefined = exp_instance_type.definition.$nodeDescription?.name;

            /*if (!this.isTypeOrExtendsType(act_instance_type, exp_instance_name)) {
                accept('error',
                    `Expected instance of ${exp_instance_name} but found ${act_instance_type.definition.$nodeDescription?.name}`,
                    { node: attr, property: 'value' }
                );
            }*/ //TODO unbreak this. Need to get instance out.
        }
    }

    isTypeOrExtendsType(actual:Instance, expected_name:string|undefined):boolean {
        //todo climb up supertype searching for match until no supertype
        let matched = false;
        let cur_type: Reference<ClassDefinition> | null = actual.definition;
        let cur_name = cur_type.$nodeDescription?.name
        while (!matched) {
            if (cur_type == null) return false;
            if (cur_name == expected_name) {
                return true;
            }
            cur_type = cur_type.ref?.superType ?? null;
            if (cur_type == null) { //no supertype
                return false;
            }
            cur_name = cur_type.ref?.name;
        }

        return false;
    }

    getExpressionType(expr: any): { type: string, expression: any } {
        console.log("HELP ANYONE TEHRE!s")
        // Literal types
        if (isStringLiteral(expr)) return { type: 'StringType', expression: expr };
        if (isBooleanLiteral(expr)) return { type: 'BooleanType', expression: expr };
        if (isIntegerLiteral(expr)) return { type: 'IntType', expression: expr };
        if (isRealLiteral(expr)) return { type: 'RealType', expression: expr };
        if (isInstance(expr)) {
            console.log(`instance:${expr.definition?.ref?.name}`);
            console.log(`instance:${expr.definition?.ref?.superType?.ref?.name}`);
            return { type: 'InstanceType', expression: expr };
        }
    
        // References
        if (isDataType(expr)) return { type: 'DataType', expression: expr };
        if (isTypeDefinitionReference(expr)) { //TODO no idea if this is right. Before it was "isConstantReference"
            const constant = expr.definition?.ref;
            return constant?.$type
                ? this.getExpressionType(constant.$type)
                : { type: 'unknown', expression: expr };
        }
        if (isSelfReference(expr)) return { type: 'self', expression: expr };
    
        // Value containers
        if (isParantheses(expr)) return this.getExpressionType(expr.subExpression);
        if (isList(expr)) return { type: 'ArrayType', expression: expr };
    
        // Expressions that wrap sub-expressions
        if (isUnaryAddOrSubtractExpression(expr)) return this.getExpressionType(expr.subExpression);
        if (isPowerOfExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isMultiplyDivideModuloExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isAddOrSubtractExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isComparisonExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isNotExpression(expr)) return this.getExpressionType(expr.operand);
        if (isAndExpression(expr) || isXorExpression(expr) || isOrExpression(expr)) {
            if (expr.subExpressions.length > 0) {
                return this.getExpressionType(expr.subExpressions[0]);
            }
            return { type: 'unknown', expression: expr };
        }
    
        // Function call
        if (isCall(expr)) return { type: 'unknown', expression: expr };
    
        // Fallback
        return { type: 'unknown', expression: expr };
    }
    
    checkInstanceAttributeDefinitions(instance: Instance, accept: ValidationAcceptor): void {
        console.log("SAY SOMETHING")
        const classDef = instance.definition?.ref;
        if (!classDef) return;
    
        const allowedDefs = new Set<AttributeDefinition>(this.getAllAttributes(classDef));
        const allowedNames = new Set(Array.from(allowedDefs).map(def => def.name));
        //console.log('AllowedDefs for type', typeDef.name, ':', Array.from(allowedDefs).map(d => d.name));
        for (const attr of instance.attributes) {
            const attrDef = attr.definition?.ref;
            if (attrDef && !allowedNames.has(attrDef.name)) {
                accept('error',
                    `Attribute ${attrDef.name} is not defined in type ${classDef.name} or its supertypes.`,
                    { node: attr, property: 'definition' }
                );
            }
        }
    }

    getAllAttributes(typeDef: ClassDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<ClassDefinition>();
    
        function collect(current: ClassDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            //console.log(current.$type);
    
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            } else {
                //console.log("attributes are not an array");
                //console.log(current.$type);
            }
    
            collect(current.superType?.ref);
        }
    
        collect(typeDef);
        return result;
    }

}
